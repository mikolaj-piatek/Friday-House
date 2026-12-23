// THE ONLY core file that module tests (modules/<id>/test/) may import besides server/core/api.ts.
// startWorld([serverModule]) runs the real server with a temporary database and a movable clock.
export { startWorld, type Client, type World } from '../auth/test/helpers.ts';
