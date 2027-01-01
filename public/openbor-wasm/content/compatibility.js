// One registry for preflight and play. Stage original bytes until the user chooses a mode.
(() => {
    const engine = 'OpenBOR 4.0 · Build 7728';
    const rules = [
        {id:'depth', title:'Player depth limits', unit:'calls',
            description:'Read PLAYER_MIN_Z and PLAYER_MAX_Z as runtime values.',
            apply: (path, bytes, context) => window.prepareOpenBorScript(path, bytes, context.log)},
        {id:'movies', title:'WebM cutscenes', unit:'clips',
            description:'Play scene videos in the browser to avoid the engine decoder crash.',
            apply: (path, bytes, context) => context.movies.prepare(path, bytes)},
        {id:'paths', title:'File name matching', unit:'mixed-case paths',
            description:'Ignore upper and lower case in game file names, as on Windows.'},
    ];
    function amount(n, unit) {
        const label = n === 1 ? unit.replace(/s$/, '') : unit;
        return n.toLocaleString() + ' ' + label;
    }
    function enabled(mode, manual = {}) {
        return Object.fromEntries(rules.map(r => [r.id, mode === 'automatic' || (mode === 'manual' && manual[r.id] !== false)]));
    }
    function inspect(staged) {
        const hits = Object.fromEntries(rules.map(rule => [rule.id, []]));
        const warnings = [];
        const lookup = new Map();
        const decoder = new TextDecoder();
        const versions = new Set();
        const videos = [];
        let current;
        const context = {
            log: (_tag, text, line) => hits.depth.push(current + ':' + line + ' · ' + text.split(' • ').pop().split(' via ')[0]),
            movies: window.createSceneVideo(() => {}, (name, line) => {
                hits.movies.push(current + ':' + line + ' → ' + name);
                videos.push(name);
            })
        };
        for (const [path, bytes] of staged) {
            current = path;
            const key = path.toLowerCase();
            if (path !== key) hits.paths.push(path);
            if (lookup.has(key)) warnings.push('Case collision • ' + path + ' and ' + lookup.get(key));
            lookup.set(key, path);
            if (!/\.(c|h|txt)$/i.test(path)) continue;
            for (const rule of rules) rule.apply?.(path, bytes, context);
            if (/^\/data\/(?:models|levels|video|menu|script|version|openbor)\.txt$/.test(key)) {
                const text = decoder.decode(bytes);
                for (const match of text.matchAll(/^\s*(?:#|\/\/)?\s*(?:target\s+|requires?\s+)?openbor[ _-]*(?:version|build|v)?[\s:=]*(\d+(?:\.\d+)*(?:[ \t]+build[ \t]+\d+)?)/gim)) {
                    versions.add(match[1]);
                }
            }
        }
        for (const version of versions) {
            const build = /(?:^|build\s+)(\d{4,})$/i.exec(version);
            const family = /^(\d+)\.(\d+)/.exec(version);
            if ((build && build[1] !== '7728') || (family && family[0] !== '4.0')) {
                warnings.push('Project mentions OpenBOR ' + version + ' • verify behavior with ' + engine);
            }
        }
        for (const name of ['models.txt','levels.txt']) {
            const path = lookup.get('/data/' + name);
            if (!path) { warnings.push('Missing /data/' + name); continue; }
            decoder.decode(staged.get(path)).split(/\r?\n/).forEach((line, i) => {
                const match = /^\s*(?:(?:load|know)\s+\S+|file|scene)\s+"?(data[\\/][^"\s#]+)/i.exec(line);
                if (match && !lookup.has('/' + match[1].replaceAll('\\','/').toLowerCase()))
                    warnings.push(path + ':' + (i+1) + ' • Missing reference ' + match[1]);
            });
        }
        for (const video of videos) if (!lookup.has('/' + video.toLowerCase())) warnings.push('Missing movie • ' + video);
        return {hits, warnings, versions: [...versions]};
    }
    function apply(path, bytes, selection, context) {
        for (const rule of rules) if (selection[rule.id] && rule.apply) bytes = rule.apply(path, bytes, context);
        return bytes;
    }
    function review(projectId, staged, log) {
        const report = inspect(staged);
        const key = 'openbor.compat.v1.' + projectId;
        let saved;
        try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* use defaults */ }
        let mode = ['automatic','manual','strict'].includes(saved?.mode) ? saved.mode : 'automatic';
        const manual = enabled('manual', saved?.manual || {});
        const byId = id => document.getElementById(id);
        const panel = byId('compat');
        const radios = [...panel.querySelectorAll('input[name=mode]')];
        byId('game-name').textContent = document.title;
        byId('build').textContent = engine;
        byId('target').textContent = report.versions.length ? 'Project version hints • ' + report.versions.join(', ') : 'Target version unspecified';
        const rows = rules.map(rule => {
            const row = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.id = 'rule-' + rule.id;
            const body = document.createElement('span');
            const title = document.createElement('b');
            title.textContent = rule.title;
            const description = document.createElement('small');
            description.textContent = rule.description;
            body.append(title, description);
            const count = document.createElement('span');
            count.className = 'count';
            count.textContent = amount(report.hits[rule.id].length, rule.unit);
            row.append(input, body, count);
            byId('rules').append(row);
            input.onchange = () => { manual[rule.id] = input.checked; refresh(); };
            return input;
        });
        function refresh() {
            const selection = enabled(mode, manual);
            radios.forEach(input => input.checked = input.value === mode);
            rows.forEach((input,i) => {
                input.checked = selection[rules[i].id];
                input.disabled = mode !== 'manual';
            });
            const notes = [...report.warnings];
            if (!selection.movies && report.hits.movies.length) notes.unshift('Native WebM playback can stop this engine.');
            if (!selection.depth && report.hits.depth.length) notes.unshift('Legacy depth constants can stop script compilation.');
            if (!selection.paths && report.hits.paths.length) notes.unshift('References must match file names exactly.');
            const count = rules.filter(r => selection[r.id] && report.hits[r.id].length).length;
            byId('findings').textContent = amount(count, 'matching rules') + ' enabled · ' + amount(notes.length, 'warnings');
            const detail = [...notes];
            for (const r of rules) {
                const hits = report.hits[r.id];
                if (hits.length) detail.push('', r.title + (selection[r.id] ? ' · enabled' : ' · off'), ...hits.slice(0, 100));
                if (hits.length > 100) detail.push('Showing first 100 of ' + hits.length);
            }
            byId('results').textContent = detail.join('\n').trim() || 'No known issues detected by these rules.';
            byId('mode-note').textContent = {
                automatic:'Use all verified fixes for the bundled engine.',
                manual:'Choose which fixes to use for this project.',
                strict:'Run without compatibility fixes. Legacy games may stop.'
            }[mode];
        }
        radios.forEach(input => input.onchange = () => {mode = input.value; refresh();});
        refresh();
        panel.hidden = false;
        byId('launch').focus();
        return new Promise(resolve => {
            byId('launch').onclick = () => {
                try { localStorage.setItem(key, JSON.stringify({mode,manual})); } catch { /* session only */ }
                const selection = enabled(mode, manual);
                log('Compatibility', engine + ' • ' + mode + ' • ' + byId('findings').textContent);
                for (const r of rules) log('Rule', r.title + ' • ' + (selection[r.id] ? 'enabled' : 'off') + ' • ' + amount(report.hits[r.id].length, r.unit));
                for (const warning of report.warnings.slice(0,100)) log('Preflight', warning);
                panel.hidden = true;
                byId('launch').onclick = null;
                rows.forEach(input => input.onchange = null);
                radios.forEach(input => input.onchange = null);
                byId('canvas').focus();
                resolve(selection);
            };
        });
    }
    function fit(width, height, availableWidth, availableHeight) {
        const scale = Math.max(0, Math.min(availableHeight / height, availableWidth / width));
        return [width * scale, height * scale];
    }
    window.workbenchCompatibility = {rules, enabled, inspect, apply, review, fit};
})();
