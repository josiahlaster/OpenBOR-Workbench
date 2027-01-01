// Keep the scene parser in charge of ordering. Each video becomes a short GIF
// cue in MEMFS only. Hold the next Emscripten sleep until the browser finishes.
window.createSceneVideo = function (log, onCue, foldCase = true) {
    const cues = new Map();
    const marker = Uint8Array.from(atob('R0lGODlhEAAQAPcfMQAAAAEBAQICAgMDAwQEBAUFBQYGBgcHBwgICAkJCQoKCgsLCwwMDA0NDQ4ODg8PDxAQEBERERISEhMTExQUFBUVFRYWFhcXFxgYGBkZGRoaGhsbGxwcHB0dHR4eHh8fHyAgICEhISIiIiMjIyQkJCUlJSYmJicnJygoKCkpKSoqKisrKywsLC0tLS4uLi8vLzAwMDExMTIyMjMzMzQ0NDU1NTY2Njc3Nzg4ODk5OTo6Ojs7Ozw8PD09PT4+Pj8/P0BAQEFBQUJCQkNDQ0REREVFRUZGRkdHR0hISElJSUpKSktLS0xMTE1NTU5OTk9PT1BQUFFRUVJSUlNTU1RUVFVVVVZWVldXV1hYWFlZWVpaWltbW1xcXF1dXV5eXl9fX2BgYGFhYWJiYmNjY2RkZGVlZWZmZmdnZ2hoaGlpaWpqamtra2xsbG1tbW5ubm9vb3BwcHFxcXJycnNzc3R0dHV1dXZ2dnd3d3h4eHl5eXp6ent7e3x8fH19fX5+fn9/f4CAgIGBgYKCgoODg4SEhIWFhYaGhoeHh4iIiImJiYqKiouLi4yMjI2NjY6Ojo+Pj5CQkJGRkZKSkpOTk5SUlJWVlZaWlpeXl5iYmJmZmZqampubm5ycnJ2dnZ6enp+fn6CgoKGhoaKioqOjo6SkpKWlpaampqenp6ioqKmpqaqqqqurq6ysrK2tra6urq+vr7CwsLGxsbKysrOzs7S0tLW1tba2tre3t7i4uLm5ubq6uru7u7y8vL29vb6+vr+/v8DAwMHBwcLCwsPDw8TExMXFxcbGxsfHx8jIyMnJycrKysvLy8zMzM3Nzc7Ozs/Pz9DQ0NHR0dLS0tPT09TU1NXV1dbW1tfX19jY2NnZ2dra2tvb29zc3N3d3d7e3t/f3+Dg4OHh4eLi4uPj4+Tk5OXl5ebm5ufn5+jo6Onp6erq6uvr6+zs7O3t7e7u7u/v7/Dw8PHx8fLy8vPz8/T09PX19fb29vf39/j4+Pn5+fr6+vv7+/z8/P39/f7+/v///yH5BAQKAB8ALAAAAAAQABAAAAgdAAEIHEiwoMGDCBMqXMiwocOHECNKnEixosWBAQEAIfkEBQoAAQAsDwAPAAEAAQAACAQAAwQEADs='), c => c.charCodeAt(0));
    const normal = path => {
        const clean = path.replaceAll('\\', '/').replace(/^\.?\//, '');
        return foldCase ? clean.toLowerCase() : clean;
    };
    function prepare(path, bytes) {
        if (!/\.txt$/i.test(path)) return bytes;
        const source = new TextDecoder('windows-1252').decode(bytes);
        const command = /^[ \t]*video[ \t]+(?:"([^"\r\n]+\.webm)"|([^\s"]+\.webm))(?=[ \t\r\n]|$)([^\r\n]*)/gim;
        let offset = 0;
        const pieces = [];
        for (const m of source.matchAll(command)) {
            const relative = normal(m[1] || m[2]);
            const name = 'data/' + relative.replace(/^data\//i, '');
            onCue?.(name, source.slice(0, m.index).split('\n').length);
            const flags = m[3].trim().split(/\s+/);
            const cue = 'data/__wb_movie_' + cues.size + '.gif';
            cues.set(cue, {name, noSkip: !!Number(flags[1])});
            pieces.push(bytes.subarray(offset, m.index), new TextEncoder().encode('animation ' + cue + ' 0 0 1 1'));
            offset = m.index + m[0].length;
        }
        if (!pieces.length) return bytes;
        pieces.push(bytes.subarray(offset));
        const result = new Uint8Array(pieces.reduce((size, part) => size + part.length, 0));
        let index = 0;
        for (const part of pieces) { result.set(part, index); index += part.length; }
        return result;
    }
    function play(movie) {
        return new Promise(resolve => {
            const layer = document.createElement('div');
            layer.id = 'movie-layer';
            const video = document.createElement('video');
            video.playsInline = true;
            const start = document.createElement('button');
            start.textContent = 'Play video with sound';
            start.hidden = true;
            const skip = document.createElement('button');
            skip.textContent = 'Skip video';
            skip.hidden = movie.noSkip;
            layer.append(video, start, skip);
            document.body.append(layer);
            const url = URL.createObjectURL(movie.blob);
            let ended = false;
            function finish(reason) {
                if (ended) return;
                ended = true;
                clearTimeout(timeout);
                window.removeEventListener('keydown', key, true);
                window.removeEventListener('keyup', key, true);
                video.pause();
                video.removeAttribute('src');
                video.load();
                layer.remove();
                URL.revokeObjectURL(url);
                document.getElementById('canvas').focus();
                log('WebM', reason + ' • ' + movie.name);
                resolve();
            }
            function key(e) {
                if (e.target instanceof HTMLButtonElement && e.key !== 'Escape') return;
                e.stopImmediatePropagation();
                if (e.type === 'keydown' && e.key === 'Escape' && !movie.noSkip) finish('Skipped');
            }
            window.addEventListener('keydown', key, true);
            window.addEventListener('keyup', key, true);
            skip.onclick = () => finish('Skipped');
            video.onended = () => finish('Completed');
            video.onerror = () => finish('Browser decode failed: ' + (video.error?.message || 'unknown error'));
            const timeout = setTimeout(() => {
                if (!ended) { skip.hidden = false; skip.textContent = 'Continue game'; }
            }, 15000);
            video.onstalled = () => {
                log('WebM', 'Playback stalled • ' + movie.name);
                skip.hidden = false;
                skip.textContent = 'Continue game';
            };
            video.onplaying = () => {
                clearTimeout(timeout);
                start.hidden = true;
                log('WebM', 'Playing ' + movie.name + ' • ' + video.videoWidth + '×' + video.videoHeight);
            };
            function begin() {
                video.play().catch(error => {
                    if (ended) return;
                    if (error.name !== 'NotAllowedError') return finish('Playback failed: ' + error.message);
                    start.hidden = false;
                    log('WebM', 'Click Play video with sound to allow playback');
                });
            }
            start.onclick = begin;
            video.src = url;
            begin();
        });
    }
    function attach(fs, runtime) {
        if (!cues.size) return;
        for (const cue of cues.keys()) fs.writeFile('/' + cue, marker);
        const open = fs.open;
        const sleep = runtime?.handleSleep;
        const queue = [];

        log('WebM', cues.size + ' scene commands routed to browser playback');
        if (!sleep) { log('WebM', 'No runtime sleep hook. Videos will be skipped.'); return; }
        fs.open = function(path, ...args) {
            const stream = open.call(this, path, ...args);
            const movie = typeof path === 'string' && cues.get(normal(path));
            if (movie && !queue.includes(movie)) queue.push(movie);
            return stream;
        };
        runtime.handleSleep = function(start) {
            if (!queue.length || runtime.state !== runtime.State.Normal) return sleep.call(this, start);
            const waiting = queue.splice(0);
            return sleep.call(this, wake => {
                async function playback() {
                    for (const movie of waiting) {
                        try {
                            if (!movie.name.startsWith('data/') || movie.name.split('/').includes('..')) {
                                throw new Error('Video must be inside Data');
                            }
                            const node = fs.lookupPath('/' + movie.name).node;
                            if (!node.usedBytes) throw new Error('Empty video');
                            const blob = new Blob([node.contents.subarray(0, node.usedBytes)], {type:'video/webm'});
                            await play({...movie, blob});
                        } catch (error) { log('WebM', 'Skipped ' + movie.name + ' • ' + error); }
                    }
                }
                playback().finally(() => start(wake));
            });
        };
    }
    return {prepare, attach};
};
