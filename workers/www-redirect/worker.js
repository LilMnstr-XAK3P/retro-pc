// Sends www.lilmnstr.com/* to lilmnstr.com/* with a permanent (301) redirect,
// keeping the path and query string.
export default {
  fetch(request) {
    const url = new URL(request.url);
    url.hostname = 'lilmnstr.com';
    return Response.redirect(url.toString(), 301);
  },
};
