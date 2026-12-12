// Money fields accept decimal arithmetic only, with standard operator precedence.
export function arithmetic(input: string): number {
    if (input.length > 256) throw new Error('Expression too long');
    let i = 0;
    function factor(): number {
        const sign = input[i];
        if (sign === '+' || sign === '-') {
            i++;
            return (sign === '-' ? -1 : 1) * factor();
        }
        if (input[i] === '(') {
            i++;
            const value = sum();
            if (input[i++] !== ')') throw new Error('Missing closing parenthesis');
            return value;
        }
        const decimal = /^(?:\d+\.?\d*|\.\d+)/.exec(input.slice(i));
        if (!decimal) throw new Error('Expected a number');
        i += decimal[0].length;
        return Number(decimal[0]);
    }
    function product(): number {
        let value = factor();
        while (input[i] === '*' || input[i] === '/') {
            value = input[i++] === '*' ? value * factor() : value / factor();
            if (!Number.isFinite(value)) throw new Error('Invalid result');
        }
        return value;
    }
    function sum(): number {
        let value = product();
        while (input[i] === '+' || input[i] === '-') {
            value = input[i++] === '+' ? value + product() : value - product();
        }
        return value;
    }
    const result = sum();
    if (i !== input.length || !Number.isFinite(result)) throw new Error('Invalid expression');
    return result;
}
