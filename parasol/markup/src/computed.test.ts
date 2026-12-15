import { describe, expect, it } from 'vitest';
import { familiesOf, namesIn, pxOf, rgbToHex, stepNumber } from './computed';

describe('Style tool computed values', () => {
	it('splits a font stack', () => {
		expect(familiesOf(`'Inter Variable', "Newsreader", system-ui, sans-serif`)).toEqual(['Inter Variable', 'Newsreader', 'system-ui', 'sans-serif']);
	});
	it('turns rgb into hex', () => {
		expect(rgbToHex('rgb(224, 224, 224)')).toBe('#e0e0e0');
		expect(rgbToHex('rgba(0, 0, 0, 0.5)')).toBe('#000000');
		expect(rgbToHex('#abcdef')).toBe('#abcdef');
	});
	it('reads lengths as px', () => {
		expect(pxOf('font-size', '17px', 17)).toBe(17);
		expect(pxOf('line-height', 'normal', 20)).toBe(24);
		expect(pxOf('letter-spacing', 'normal', 20)).toBe(0);
		expect(pxOf('letter-spacing', '-0.34px', 17)).toBe(-0.34);
	});
	it('steps the first number in a value', () => {
		expect(stepNumber('12px', 1)).toBe('13px');
		expect(stepNumber('0.5', 0.1)).toBe('0.6');
		expect(stepNumber('-2px 4px', 10)).toBe('8px 4px');
		expect(stepNumber('auto', 1)).toBeNull();
	});
});

describe('namesIn', () => {
	it('lists the names a block sets, shorthands as written', () => {
		expect(namesIn('margin: 0px; background: url("a;b.png"); --x: 1; -webkit-font-smoothing: auto; color: red')).toEqual(['margin', 'background', 'color']);
	});
});
