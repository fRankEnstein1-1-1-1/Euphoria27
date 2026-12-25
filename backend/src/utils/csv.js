export function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

    for (let i = 0; i < input.length; i += 1) {
        const char = input[i];

        if (quoted) {
            if (char !== '"') cell += char;
            else if (input[i + 1] === '"') {
                cell += '"';
                i += 1;
            } else quoted = false;
        } else if (char === '"') quoted = true;
        else if (char === ',') {
            row.push(cell.trim());
            cell = '';
        } else if (char === '\n') {
            rows.push([...row, cell.trim()]);
            row = [];
            cell = '';
        } else cell += char;
    }
    rows.push([...row, cell.trim()]);

    return rows;
}