/** How far (pt) a slow drag has to go to turn the page. */
const PAGE_DISTANCE = 60;
/** How fast (pt/s) a flick has to be to turn it over any distance. */
const PAGE_VELOCITY = 650;

/**
 * Which way a sideways swipe pages: 1 is the next piece (swiping left), −1 the
 * previous one, 0 neither. A flick is judged by its speed, because a quick one
 * can end with almost no distance recorded.
 */
export function pageStep(translationX: number, velocityX: number): 1 | -1 | 0 {
  'worklet';
  if (Math.abs(velocityX) > PAGE_VELOCITY) return velocityX < 0 ? 1 : -1;
  if (Math.abs(translationX) > PAGE_DISTANCE) return translationX < 0 ? 1 : -1;
  return 0;
}
