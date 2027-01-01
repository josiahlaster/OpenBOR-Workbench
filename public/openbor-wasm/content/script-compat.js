// Build 7728 exposes the player depth limits as runtime variants.
// Work only on the copy entering MEMFS. Preserve byte offsets and original encoding.
window.prepareOpenBorScript = function (path, bytes, report) {
    if (!/\.(?:c|h|txt)$/i.test(path)) return bytes;
    // One character per byte for match offsets, including legacy non-UTF8 comments.
    const source = new TextDecoder('windows-1252').decode(bytes);
    if (!/PLAYER_(?:MIN|MAX)_Z/i.test(source)) return bytes;
    const token = /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*"|\b(openborconstant)(?=\s*\(\s*"(PLAYER_(?:MIN|MAX)_Z)"\s*\))/gi;
    let result = bytes;
    const replacement = new TextEncoder().encode('openborvariant ');
    for (const match of source.matchAll(token)) {
        if (!match[1]) continue;
        if (result === bytes) result = bytes.slice();
        result.set(replacement, match.index);
        report('Compatibility', path + ' • ' + match[2] + ' via openborvariant (playtest only)', source.slice(0,match.index).split('\n').length);
    }
    return result;
};
