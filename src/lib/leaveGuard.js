/**
 * Lets a page with unsaved changes stop the user from leaving by mistake.
 * The page registers a guard; the app calls it with "go on" before switching pages.
 */
let guard = null;
export const setLeaveGuard = (fn) => { guard = fn; };
export const clearLeaveGuard = (fn) => { if (guard === fn) guard = null; };
/** Runs proceed() now, or after the page has asked the user. */
export const leavePage = (proceed) => (guard ? guard(proceed) : proceed());
