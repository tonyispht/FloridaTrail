// The A.T. game's Trail Days festival. Florida's own gathering (the thru-hiker kickoff at the southern terminus) is a trail moment in moments.js.
export function makeFestival({ dateRaw }) {
  return { here: () => false, info: () => null, date: dateRaw, rows: () => [], open() {}, menu() {}, visit() {}, tick() {}, reset() {}, leave() {} };
}
