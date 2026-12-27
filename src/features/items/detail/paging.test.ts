import { pageStep } from './paging';

describe('pageStep', () => {
  it('pages by distance on a slow drag', () => {
    expect(pageStep(-90, -100)).toBe(1);
    expect(pageStep(90, 100)).toBe(-1);
  });

  it('pages by speed on a flick, even with no distance recorded', () => {
    expect(pageStep(0, -900)).toBe(1);
    expect(pageStep(0, 900)).toBe(-1);
  });

  it('follows the flick when it reverses the drag', () => {
    expect(pageStep(-90, 900)).toBe(-1);
  });

  it('stays put on a short, slow drag', () => {
    expect(pageStep(-40, -200)).toBe(0);
    expect(pageStep(0, 0)).toBe(0);
  });
});
