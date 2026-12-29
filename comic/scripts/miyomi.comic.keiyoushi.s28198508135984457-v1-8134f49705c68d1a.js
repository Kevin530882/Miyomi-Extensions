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

var CONFIG = {"baseUrl":"https://manhwa18.com","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi Manhwa18.kt; SDK v1 text search/read flow.
 */
function mhDocument(url) { return requestText(absolute(CONFIG.baseUrl+"/",url)); }
function mhIdentity(url) { return url.replace(/^https:\/\/[^/]+/,""); }
function mhStyle(row,base) { var match=/url\('([^']+)'\)/.exec(row.attrs.style || ""); return match ? absolute(base,match[1]) : undefined; }
function mhCatalog(query,page,sort) {
    var doc=mhDocument("/tim-kiem?sort="+sort+"&page="+page+(query ? "&q="+encodeURIComponent(query) : ""));
    return {items:nodes(doc.body,".thumb-item-flow").map(function(row) {
        var href=first(row.html,"a").attrs.href;
        if(!href) throw new Error("Manhwa18 title link absent");
        var image=first(row.html,".lazy-bg").attrs["data-bg"];
        return {url:mhIdentity(absolute(doc.url,href)),title:first(row.html,".series-title a").text,coverUrl:image ? absolute(doc.url,image) : mhStyle(first(row.html,".img-in-ratio"),doc.url)};
    }),hasNextPage:nodes(doc.body,".pagination_wrap a.next").length>0};
}
function getPopular(page) { return mhCatalog("",page,"top"); }
function getLatest(page) { return mhCatalog("",page,"update"); }
function search(query,page) { return mhCatalog(query,page,"update"); }
function getDetails(url) {
    var doc=mhDocument(url), title=first(doc.body,".series-name a, .au-bento h1, .au-crumb a:last-child").text;
    if(!title) throw new Error("Manhwa18 details absent");
    var result={url:url,title:title,summary:first(doc.body,".summary-content").text,coverUrl:mhStyle(first(doc.body,".series-cover .img-in-ratio"),doc.url),status:"unknown"};
    nodes(doc.body,".series-information .info-item").forEach(function(row) {
        var name=first(row.html,".info-name").text.toLowerCase(), value=first(row.html,".info-value").text;
        if(name.indexOf("author")>=0) result.author=value;
        if(name.indexOf("genre")>=0) result.genres=nodes(row.html,".info-value a").map(function(link) { return link.text; });
        if(name.indexOf("status")>=0) result.status=value.toLowerCase().replace(/ /g,"")==="ongoing" ? "ongoing" : value.toLowerCase().replace(/ /g,"")==="completed" ? "completed" : "unknown";
    });
    if (!result.author) result.author=first(doc.body,".fantrans-value a").text;
    return result;
}
function getChapters(url) {
    var doc=mhDocument(url);
    return nodes(doc.body,"div.au-chgrid a.au-chtile, ul.list-chapters > a").map(function(row) {
        return {url:mhIdentity(absolute(doc.url,row.attrs.href)),name:row.attrs["data-name"] || row.attrs.title};
    });
}
function getPages(url) {
    var doc=mhDocument(url);
    return nodes(doc.body,"#chapter-content img.lazy").map(function(row) { return {url:absolute(doc.url,row.attrs["data-src"])}; });
}
