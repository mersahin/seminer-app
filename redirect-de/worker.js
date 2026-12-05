// almanyada-emlak.de -> almanyada-emlak.com (same subdomain, path and query), permanent redirect.
export default {
  fetch(request) {
    const url = new URL(request.url);
    url.hostname = url.hostname.replace(/almanyada-emlak\.de$/, "almanyada-emlak.com");
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  },
};
