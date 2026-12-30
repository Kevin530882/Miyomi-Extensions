/* SPDX-License-Identifier: Apache-2.0
 * Miyomi contributors: portable synchronous SDK v1 helpers, 2026.
 */
function absolute(base, value) {
    if (/^https:\/\//.test(value)) return value;
    if (/^\/\//.test(value)) return "https:" + value;
    if (/^[a-z]+:/i.test(value)) throw new Error("Unsupported URL scheme");
    var origin = /^(https:\/\/[^/]+)/.exec(base);
    if (!origin) throw new Error("HTTPS URL required");
    var path = value.charAt(0) === "/" ? value : base.replace(/[?#].*$/, "").replace(/[^/]*$/, "") + value;
    if (path.charAt(0) === "/") path = origin[1] + path;
    var pair = /^(https:\/\/[^/]+)([^?#]*)(.*)$/.exec(path), segments = [];
    pair[2].split("/").forEach(function (part) {
        if (part === "..") segments.pop();
        else if (part !== ".") segments.push(part);
    });
    return pair[1] + segments.join("/") + pair[3];
}
function requestText(url, headers) {
    var response = miyomi.request(url, "GET", headers || {}, null);
    if (!response.ok) throw new Error(response.error || ("HTTP " + response.status));
    return {body: response.body, url: response.finalUrl || url};
}
function requestJSON(url, headers) { return JSON.parse(requestText(url, headers).body); }
function nodes(html, selector) { return miyomi.queryAll(html, selector); }
function first(html, selector) { return nodes(html, selector)[0] || {text: "", html: "", attrs: {}}; }
function cleanDescription(html) {
    if (!html) return "";
    if (html.indexOf("<") < 0) return html;
    return nodes(html, "body").map(function (n) { return n.text; }).join(" ");
}

var CONFIG = {"baseUrl":"https://comicasura.net","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi ComicAsura.kt and MangaThemesia.kt.
 * Modified: synchronous SDK v1; native filters/dates and rate limit UI omitted.
 */
function caDocument(url) { return requestText(absolute(CONFIG.baseUrl+"/",url),{Referer:CONFIG.baseUrl+"/"}); }
function caIdentity(url) { return url.replace(/^https:\/\/[^/]+/,""); }
function caImage(row,base) { var image=row.attrs["data-src"] || row.attrs["data-lazy-src"] || row.attrs.src; return image ? absolute(base,image.trim()) : undefined; }
function caCatalog(query,page,sort) {
    var doc=caDocument("/advanced-search/?name="+encodeURIComponent(query)+"&page="+page+"&sort="+sort);
    return {items:nodes(doc.body,".grid > a[href*=manga], .flex-wrap.flex a[href*=manga]").map(function(row) {
        var image=first(row.html,"img");
        return {url:caIdentity(absolute(doc.url,row.attrs.href)),title:image.attrs.title,coverUrl:caImage(image,doc.url)};
    }),hasNextPage:nodes(doc.body,"a:has(img[alt=Next])").length>0};
}
function getPopular(page) { return caCatalog("",page,"rating"); }
function getLatest(page) { return caCatalog("",page,"latest"); }
function search(query,page) { return caCatalog(query,page,""); }
function getDetails(url) {
    var doc=caDocument(url), detail=first(doc.body,"body");
    if (!first(detail.html,".comic-title-content").text) throw new Error("Comic Asura details absent");
    var status=first(detail.html,"div:contains(Status) + div").text.toLowerCase();
    return {url:url,title:first(detail.html,".comic-title-content").text,coverUrl:caImage(first(detail.html,"img[alt=poster]"),doc.url),
        author:first(detail.html,".infotable tr:contains(Author) td:last-child, .tsinfo .imptdt:contains(Author) i, .fmed b:contains(Author)+span").text,
        artist:first(detail.html,".infotable tr:contains(artist) td:last-child, .tsinfo .imptdt:contains(artist) i, .fmed b:contains(artist)+span").text,
        summary:first(detail.html,".comic-content.mobile").text,genres:nodes(detail.html,"div.hidden div:contains(Genres) + div > a").map(function(row) { return row.text; }),
        status:/ongoing|on going/.test(status) ? "ongoing" : /completed|finished/.test(status) ? "completed" : "unknown"};
}
function getChapters(url) {
    var doc=caDocument(url);
    return nodes(doc.body,".chapter-items").map(function(row) { var link=first(row.html,"a"); if (!link.attrs.href) throw new Error("Comic Asura chapter URL absent"); return {url:caIdentity(absolute(doc.url,link.attrs.href)),name:first(row.html,".text-sm.text-white").text}; });
}
function getPages(url) {
    var doc=caDocument(url), images=nodes(doc.body,"div > img.object-cover.mx-auto");
    if (!images.length) throw new Error("Comic Asura reader images absent; challenge/site review required");
    return images.map(function(row) { return {url:caImage(row,doc.url),headers:{Referer:doc.url}}; });
}
