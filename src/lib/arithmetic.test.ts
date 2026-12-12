import { expect, it } from 'vitest';
import { arithmetic } from './arithmetic';

it('calculates money expressions', () => {
    expect(arithmetic('3+2*(1.5+.5)')).toBe(7);
    expect(arithmetic('-(9-2)/2')).toBe(-3.5);
    expect(arithmetic('4--2')).toBe(6);
});
it.each(['1/0', '2+', '()', '1.2.3', 'abc', '(1', '1'.repeat(257)])('rejects %s', input => {
    expect(() => arithmetic(input)).toThrow();
});
