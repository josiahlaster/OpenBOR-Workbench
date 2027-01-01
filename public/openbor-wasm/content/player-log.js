// This runs before the loader so initialization failures are visible too.
(() => {
    const panel = document.getElementById('player-log');
    const output = document.getElementById('log-lines');
    const status = document.getElementById('log-status');
    const toggle = document.getElementById('log-toggle');
    const lines = [];
    const recent = [];
    let timer, stopped = false, lastError = '', compileCause = '';
    const summary = document.createElement('div');
    summary.id = 'log-summary';
    output.before(summary);
    function show(open) {
        output.hidden = !open;
        toggle.textContent = open ? 'Hide log' : 'Show log';
        toggle.setAttribute('aria-expanded', String(open));
        window.dispatchEvent(new Event('resize'));
    }
    function render() {
        timer = null;
        const follow = output.scrollHeight - output.clientHeight - output.scrollTop < 32;
        output.textContent = lines.slice(-400).join('\n');
        if (follow) output.scrollTop = output.scrollHeight;
    }
    function log(tag, message) {
        const time = new Date().toTimeString().slice(0, 8);
        const value = message?.stack || String(message);
        for (const line of value.trimEnd().split(/\r?\n/)) {
            if (!line.trim()) continue;
            if (/can't find openbor constant/i.test(line)) compileCause = line.trim();
            if (/script compile error/i.test(line)) {
                compileCause = [compileCause, line.trim()].filter(Boolean).join(' • ');
            }
            if (tag !== 'Open failed' && /unable to|cannot |could not |fatal error|failed to|out of memory|script error|not found|invalid |runtimeerror/i.test(line)) {
                lastError = line.trim().slice(0, 500);
            }
            lines.push('[' + time + '] ' + tag + '  ' + line.slice(0, 4096));
        }
        if (lines.length > 5000) lines.splice(0, lines.length - 5000);
        if (!timer) timer = setTimeout(render, 100);
    }
    function stop(reason) {
        log('STOP', reason);
        if (!stopped && recent.length) log('Last files opened', recent.join(' → '));
        stopped = true;
        status.textContent = 'Stopped';
        panel.dataset.stopped = 'true';
        summary.textContent = compileCause || lastError || String(reason).slice(0, 500);
        show(true);
        clearTimeout(timer);
        render();
        output.scrollTop = output.scrollHeight;
    }
    function attach(fs) {
        // The bundled runtime keeps running after exit and may skip Module.onExit.
        if (typeof window.quit_ === 'function') {
            const quit = window.quit_;
            window.quit_ = (code, error) => {
                // This build returns 0 from main while its asynchronous game loop continues.
                if (code !== 0) stop('OpenBOR exit ' + code + ' • ' + (error?.message || error));
                else log('Runtime', 'Main returned 0');
                return quit(code, error);
            };
        }
        const open = fs.open, write = fs.write;
        const missing = new Set(), seen = new Set();
        fs.open = function(path, ...args) {
            const name = typeof path === 'string' ? path.replaceAll('\\', '/').replace(/^\.?\//,'') : '';
            const game = /^data\//i.test(name) && !/^data\/__wb_movie_/i.test(name);
            let stream;
            try {
                stream = open.call(this, path, ...args);
            } catch (error) {
                if (game && !missing.has(name) && missing.size < 400) {
                    missing.add(name);
                    log('Open failed', name + ' (errno ' + error.errno + ', may be optional)');
                }
                throw error;
            }
            if (game) {
                recent.push(name);
                if (recent.length > 8) recent.shift();
                if (!seen.has(name) && (/^data\/[^/]+$/i.test(name) || /\.(txt|c|h|webm)$/i.test(name))) {
                    seen.add(name);
                    log('Opened', name);
                }
            }
            return stream;
        };
        const decoder = new TextDecoder();
        fs.write = function(stream, buffer, offset, length, ...args) {
            const count = write.call(this, stream, buffer, offset, length, ...args);
            if (count && /\/logs\/[^/]+\.txt$/i.test(stream.path)) {
                const value = decoder.decode(buffer.subarray(offset, offset + count));
                if (value.trim()) log(stream.path.split('/').pop(), value);
            }
            return count;
        };
    }
    window.playerLog = { log, stop, attach, running() {
        if (!stopped) status.textContent = 'Engine started';
    }};
    toggle.onclick = () => { show(output.hidden); document.getElementById('canvas').focus(); };
    function report() { return lines.join('\n') + '\n'; }
    document.getElementById('log-copy').onclick = async function() {
        try {
            await navigator.clipboard.writeText(report());
            this.textContent = 'Copied';
        } catch {
            this.textContent = 'Use Save';
        }
        setTimeout(() => this.textContent = 'Copy', 1800);
    };
    document.getElementById('log-save').onclick = () => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([report()], {type: 'text/plain'}));
        link.download = 'OpenBOR-playtest.log';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    };
    window.addEventListener('error', event => {
        if (event.target instanceof HTMLScriptElement) stop('Script failed to load: ' + event.target.src);
        else if (event.message) stop(event.error || event.message);
    }, true);
    window.addEventListener('unhandledrejection', event => stop(event.reason));
    document.getElementById('canvas').addEventListener('webglcontextlost', () => stop('WebGL context lost'));
    log('Player', 'Waiting for project');
})();
