(function() {
    const myGame = window.myGame;

    const canvas = myGame.canvas;
    canvas.style.display = 'block';
    canvas.focus();
    const compatibility = window.workbenchCompatibility;
    let resolution;
    function resizeCanvas() {
        const dock = document.getElementById('player-log').getBoundingClientRect().height;
        document.body.style.setProperty('--log-height', dock + 'px');
        const [w,h] = resolution || [canvas.width || 320, canvas.height || 240];
        const [width,height] = compatibility.fit(w, h, window.innerWidth, window.innerHeight - dock);
        const container = document.getElementById('game-container');
        container.style.width = width + 'px';
        container.style.height = height + 'px';
    }
    function readResolution(text) {
        const match = /Initialized video[.\s]+(\d+)\s*[x×]\s*(\d+)/i.exec(text);
        if (!match || !Number(match[1]) || !Number(match[2])) return;
        resolution = [Number(match[1]), Number(match[2])];
        resizeCanvas();
        playerLog.log('Display', 'Fit to game resolution ' + resolution.join('×'));
    }
    new MutationObserver(resizeCanvas).observe(canvas, {attributes:true, attributeFilter:['width','height']});
    document.addEventListener('fullscreenchange', resizeCanvas);

    function isMobileDevice() {
        return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
	}

    myGame.unzipFile = async function(zipFilePath) {
        try {
            const response = await fetch(zipFilePath);
            if (!response.ok) {
                throw new Error(`Failed to load ${zipFilePath}: ${response.status} ${response.statusText}`);
            }
            const arrayBuffer = await response.arrayBuffer();
            let unzipData;
            try {
                unzipData = fflate.unzipSync(new Uint8Array(arrayBuffer));
            } catch (error) {
                console.error(`Error during unzipping ${zipFilePath}:`, error);
                throw error;
            }

            if (unzipData) {
                const result = {};
                const mimeTypeMap = {
                    'txt': 'text/plain',
                    'html': 'text/html',
                    'js': 'application/javascript',
                    'css': 'text/css',
                    'json': 'application/json',
                    'png': 'image/png',
                    'jpg': 'image/jpeg',
                    'jpeg': 'image/jpeg',
                    'gif': 'image/gif',
                    'svg': 'image/svg+xml',
                    'mp3': 'audio/mpeg',
                    'wav': 'audio/wav',
                    'mp4': 'video/mp4',
                    'webm': 'video/webm',
                    'wasm': 'application/wasm',
                    'webp': 'image/webp'
                    // Add more mappings as needed
                };

                for (const filename in unzipData) {
                    const fileData = unzipData[filename];
                    const extension = filename.split('.').pop().toLowerCase();
                    const mimeType = mimeTypeMap[extension] || 'application/octet-stream';

                    const blob = new Blob([fileData], { type: mimeType });
                    const blobURL = URL.createObjectURL(blob);
                    result[filename] = blobURL;
                }

                return result;
            } else {
                throw new Error(`Unzipping ${zipFilePath} failed, unzipData is undefined`);
            }
        } catch (error) {
            console.error(`Failed to unzip file ${zipFilePath}:`, error);
            throw error;
        }
    };

    // One MEMFS entry per file, even for Windows projects with inconsistent path casing.
    async function loadWorkbenchProject({projectId, files}) {
        const request = req => new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        const directories = new Set();
        const staged = new Map();
        const loaded = new Set();
        const overrides = new Set();
        const encoder = new TextEncoder();
        function write(path, bytes, text = false) {
            const parts = path.replaceAll('\\', '/').split('/').filter(p => p && p !== '.');
            if (parts.includes('..') || !parts.length) throw new Error('Invalid game path: ' + path);
            const root = parts.findIndex(part => part.toLowerCase() === 'data');
            const target = '/data/' + parts.slice(root + 1).join('/');
            if (overrides.has(target)) return;
            if (text) overrides.add(target);
            staged.set(target, bytes);
        }
        for (const file of files) write(file.path, encoder.encode(file.text), true);
        files.length = 0;
        const db = await request(indexedDB.open('openbor-stats'));
        try {
            const prefix = projectId + '\0';
            let after = prefix;
            for (;;) {
                const store = db.transaction('assets').objectStore('assets');
                const range = IDBKeyRange.bound(after, projectId + '\x01', true, true);
                const batch = await request(store.getAll(range, 24));
                if (!batch.length) break;
                after = batch[batch.length - 1].key;
                for (let i = 0; i < batch.length; i += 12) {
                    // Apply newer single-file overrides after packed originals in key order.
                    const group = batch.slice(i, i + 12);
                    const buffers = await Promise.all(group.map(asset => asset.blob.arrayBuffer()));
                    group.forEach((asset, index) => {
                        const bytes = new Uint8Array(buffers[index]);
                        if (asset.parts) {
                            for (const part of asset.parts) {
                                write(part.path, bytes.subarray(part.start, part.end));
                            }
                        } else write(asset.path, bytes);
                    });
                }
                myGame.LoadingOverlay.textContent = 'Loading ' + staged.size.toLocaleString() + ' files…';
            }
        } finally {
            db.close();
        }
        myGame.LoadingOverlay.textContent = 'Checking compatibility…';
        const selected = await compatibility.review(projectId, staged, playerLog.log);
        const movies = window.createSceneVideo(playerLog.log, undefined, selected.paths);
        const context = {movies, log: playerLog.log};
        const writtenText = new Set();
        for (const [path, original] of staged) {
            const target = selected.paths ? path.toLowerCase() : path;
            if (writtenText.has(target)) continue;
            if (overrides.has(path)) writtenText.add(target);
            const parent = target.slice(0, target.lastIndexOf('/'));
            if (!directories.has(parent)) {
                FS.mkdirTree(parent);
                directories.add(parent);
            }
            const bytes = compatibility.apply(target, original, selected, context);
            FS.writeFile(target, bytes, {canOwn:true});
            loaded.add(target);
        }
        staged.clear();
        playerLog.log('Mounted', loaded.size.toLocaleString() + ' files in /data');
        for (const name of ['models.txt', 'levels.txt', 'video.txt', 'menu.txt', 'script.txt', 'lifebar.txt']) {
            const path = '/data/' + name;
            playerLog.log('Check', path + (loaded.has(path) ? ' • available (' + FS.stat(path).size + ' bytes)' : ' • absent' + (['models.txt','levels.txt'].includes(name) ? '' : ' (optional)')));
        }
        playerLog.attach(FS);
        if (selected.movies) movies.attach(FS, window.Asyncify);
        if (!selected.paths) return;
        // Restrict case folding to the game tree. Preserve /Paks, /dev and save paths.
        const dataRoot = FS.lookupPath('/data').node;
        const lookup = FS.lookupNode;
        FS.lookupNode = function(parent, name) {
            if (parent === FS.root && name.toLowerCase() === 'data') return dataRoot;
            let dir = parent;
            while (dir && dir.parent !== dir && dir !== dataRoot) dir = dir.parent;
            return lookup.call(FS, parent, dir === dataRoot ? name.toLowerCase() : name);
        };
    }

    function unzipOpenBOR() {
        return myGame.unzipFile(myGame.paths['OpenBOR.zip'], {
        }).then(result => {
            myGame.unzippedFiles = result;
        });
    }

    function startGame() {
		window.Module= {
			locateFile: function(path) {
				if (path.endsWith('.wasm')) {
					return myGame.unzippedFiles['OpenBOR.wasm'];
				}
				return path;
			},
			preRun: [
				function() {
					window.Module.addRunDependency('unpack');

                    playerLog.log('Loader', 'Reading local project files');
                    try {
                        FS.mkdir('/Paks');
                    } catch (e) {
                        console.log("/Paks directory already exists");
                    }
                    const pakFilename = "Workbench.pak";
					if (myGame.assetType === 'pak') {
						FS.createPreloadedFile('/Paks', pakFilename, myGame.paths.assetsPaths[0], true, false,
							function() {
								console.log(`Successfully loaded ${pakFilename}`);
								window.Module.removeRunDependency('unpack');
                                myGame.LoadingOverlay.style.display = 'none';
							},
							function() {
								console.error(`Successfully loaded ${pakFilename}`);
								window.Module.removeRunDependency('unpack');
                                myGame.LoadingOverlay.innerText = 'Unpacking error';
							}
						);
						window.Module.arguments = [];
					} else {
						loadWorkbenchProject(myGame.snapshot)
							.then(() => {
                                try {
                                    FS.writeFile(`/Paks/${pakFilename}`, new Uint8Array());
                                    console.log(`Created empty pak file: /Paks/${pakFilename}`);
                                } catch (e) {
                                    throw e;
                                }
								window.Module.removeRunDependency('unpack');
                                myGame.LoadingOverlay.style.display = 'none';
							})
							.catch(error => {
								playerLog.stop(error);
                                console.error('Project load failed', error);
                                myGame.LoadingOverlay.innerText = 'Project load failed: ' + error.message;
							});
					};
				}
			],
			arguments: [],
			canvas: myGame.canvas,
			onRuntimeInitialized: function() {
				playerLog.running();
                playerLog.log('Runtime', 'OpenBOR initialized');
			},
			onAbort: reason => playerLog.stop('WASM abort: ' + reason),
            onExit: code => playerLog.stop('OpenBOR exit ' + code),
            print: function(text) {
                readResolution(text);
                playerLog.log('OpenBOR', text);
				console.log(text);
			},
			printErr: function(text) {
                playerLog.log('stderr', text);
				console.error(text);
			},
			setStatus: function(text) {
				if (text) {
					console.log(text);
				}
			}
		};

        const script = document.createElement('script');
        script.id = 'openbor-script';
        script.src = myGame.unzippedFiles['OpenBOR.js'];
        script.onload = () => {
            console.log('OpenBOR.js script loaded');
        };
        script.onerror = () => {
            console.error('Failed to load OpenBOR.js script');
        };
        document.body.appendChild(script);
    }

    function initGame() {

        if (isMobileDevice()) {
            const  mobileScript = document.createElement('script');
            mobileScript.src = myGame.paths['mobile.js'];
            mobileScript.onload = function() {
                console.log('Mobile script loaded');
            };
            mobileScript.onerror = function() {
                console.error('Failed to load mobile.js');
            };
            document.head.appendChild(mobileScript);
        }

        unzipOpenBOR().then(() => {
            startGame();
        }).catch((error) => {
            playerLog.stop(error);
        });
    }

    window.addEventListener('resize', resizeCanvas);
    new ResizeObserver(resizeCanvas).observe(document.getElementById('player-log'));
    resizeCanvas();

    const fflateScript = document.createElement('script');
    fflateScript.src = myGame.paths['fflate.min.js'];
    fflateScript.onload = () => {
        initGame();
    };
    fflateScript.onerror = () => {
        console.error('Failed to load fflate script');
    };
    document.head.appendChild(fflateScript);

})();