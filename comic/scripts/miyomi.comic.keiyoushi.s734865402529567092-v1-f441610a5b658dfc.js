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

var CONFIG = {"baseUrl":"https://www.mgeko.cc","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi MangaRawClub.kt and Dto.kt.
 * Modified: SDK v1 details resolve the title from the source's novel header;
 * native filter/preference UI and upload dates are not exposed.
 */
function mgDocument(url) { return requestText(absolute(CONFIG.baseUrl + "/", url)); }
function mgIdentity(url) { return url.replace(/^https:\/\/[^/]+/, ""); }
function mgImage(row, base) { var value = row.attrs["data-src"] || row.attrs.src; return value ? absolute(base, value) : undefined; }
function mgItems(html, base, searchMode) {
    return nodes(html, searchMode ? ".novel-item" : ".comic-card").map(function(row) {
        var link = first(row.html, "a"), title = first(row.html, searchMode ? ".novel-title" : ".comic-card__title a").text;
        if (!link.attrs.href || !title) throw new Error("MangaGeko catalogue identity/title absent");
        return {url:mgIdentity(absolute(base, link.attrs.href)),title:title,coverUrl:mgImage(first(row.html, searchMode ? ".novel-cover img" : ".comic-card__cover img"),base)};
    });
}
function mgBrowse(page, sort) {
    var safe = miyomi.getPref("pref_hide_nsfw") === true ? "1" : "0";
    var data = requestJSON(CONFIG.baseUrl + "/browse-comics/data/?page=" + page + "&sort=" + sort + "&safe_mode=" + safe);
    return {items:mgItems(data.results_html,CONFIG.baseUrl+"/",false),hasNextPage:data.page < data.num_pages};
}
function getPopular(page) { return mgBrowse(page,"popular_all_time"); }
function getLatest(page) { return mgBrowse(page,"latest"); }
function search(query,page) {
    if (!query.trim()) return mgBrowse(page,"popular_all_time");
    var doc=mgDocument("/search/?search="+encodeURIComponent(query.trim())+"&results="+page);
    return {items:mgItems(doc.body,doc.url,true),hasNextPage:nodes(doc.body,"nav.paging a:contains(Next)").length>0};
}
function getDetails(url) {
    var doc=mgDocument(url), header=first(doc.body,".novel-header"), title=first(header.html,"h1").text;
    if (!title) throw new Error("MangaGeko novel header/title absent");
    var author=first(doc.body,".author a").attrs.title;
    return {url:url,title:title,author:author && author.toLowerCase()!=="updating" ? author.trim() : undefined,
        summary:first(doc.body,".description").text.replace(/^.*?Summary is/,""),coverUrl:mgImage(first(doc.body,".cover img"),doc.url),
        genres:nodes(doc.body,".categories a[href*=genre]").map(function(row) { return row.text.toLowerCase().replace(/\b[a-z]/g,function(c) { return c.toUpperCase(); }); }),
        status:nodes(doc.body,"div.header-stats strong.completed").length ? "completed" : nodes(doc.body,"div.header-stats strong.ongoing").length ? "ongoing" : "unknown"};
}
function getChapters(url) {
    var doc=mgDocument(url+"all-chapters/");
    return nodes(doc.body,"ul.chapter-list > li").map(function(row) {
        var link=first(row.html,"a"), name=first(row.html,".chapter-title, .chapter-number");
        if (!link.attrs.href || !name.text) throw new Error("MangaGeko chapter identity/title absent");
        return {url:mgIdentity(absolute(doc.url,link.attrs.href)),name:"Chapter "+name.text.replace(/-eng-li$/,"" )};
    });
}
function getPages(url) {
    var doc=mgDocument(url), pages=nodes(doc.body,"#chapter-reader img").filter(function(row) { return row.attrs.src && row.attrs.src.indexOf("credits-mgeko.png")<0; });
    if (!pages.length) throw new Error("MangaGeko reader images absent");
    return pages.map(function(row) { return {url:absolute(doc.url,row.attrs.src)}; });
}
