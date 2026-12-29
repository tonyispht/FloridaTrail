// What field.js needs to know about this trail (this file is different in each of the four games).
// noro: first and last month of the busy season (0 = January); roof: may you sleep under a roof here, or in your own tent?; dew: chance of a soaked tent in the morning
const ROOF = new Set(['pavilion', 'lean', 'cabin', 'screen']);
export const LOCAL = { noro: [0, 3], places: 'camps', post: 'the camp sign', roof: (d) => ROOF.has(d.k), dew: 0.65 };
