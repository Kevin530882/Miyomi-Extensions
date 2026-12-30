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

var CONFIG = {"baseUrl":"https://www.mangahere.cc","language":"en","variant":"mangahere"};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi MangaFox.kt and Mangahere.kt.
 * Modified: synchronous SDK v1, public mobile roll reader only. Mangahere
 * desktop packed-script fallback is withheld; unsupported chapters fail.
 */
function ffAbsolute(base,value) { return absolute(base,value.replace(/^http:\/\//i,"https://")); }
function ffHeaders() { return {Cookie:"isAdult=1",Referer:CONFIG.baseUrl+"/"}; }
function ffDocument(url) { return requestText(ffAbsolute(CONFIG.baseUrl+"/",url),ffHeaders()); }
function ffIdentity(url) { return url.replace(/^https:\/\/[^/]+/,""); }
function ffCatalog(page,query,latest) {
    var here=CONFIG.variant==="mangahere", path;
    if (query!==null) path="/search?title="+encodeURIComponent(query)+(here ? "&page="+page : "")+"&genres=&nogenres=&sort=&stype=1";
    else path="/directory/"+(here ? page+".htm" : page===1 ? "" : page+".html")+(latest ? "?latest" : "");
    var doc=ffDocument(path), selector=query!==null ? "ul.manga-list-4-list li" : "ul.manga-list-1-list li";
    var items=nodes(doc.body,selector).map(function(row) {
        var link=first(row.html,here && query!==null ? ".manga-list-4-item-title > a" : "a"), image=first(row.html,"img");
        if (!link.attrs.href || !link.attrs.title) throw new Error("Catalogue title/identity absent");
        return {url:ffIdentity(ffAbsolute(doc.url,link.attrs.href)),title:link.attrs.title,coverUrl:image.attrs.src ? ffAbsolute(doc.url,image.attrs.src) : undefined};
    });
    return {items:items,hasNextPage:!here && query!==null ? false : nodes(doc.body,here ? "div.pager-list-left a:last-child" : ".pager-list-left a.active + a + a").length>0};
}
function getPopular(page) { return ffCatalog(page,null,false); }
function getLatest(page) { return ffCatalog(page,null,true); }
function search(query,page) {
    if (CONFIG.variant!=="mangahere" && page>1) return {items:[],hasNextPage:false};
    return ffCatalog(page,query,false);
}
function getDetails(url) {
    var doc=ffDocument(url), info=first(doc.body,".detail-info-right"), title=first(info.html,".detail-info-right-title-font").text;
    if (!title) throw new Error("Source detail title absent");
    var image=first(doc.body,".detail-info-cover-img"), status=first(info.html,".detail-info-right-title-tip").text.toLowerCase();
    return {url:url,title:title,author:nodes(info.html,".detail-info-right-say a").map(function(row) { return row.text; }).join(", "),
        genres:nodes(info.html,".detail-info-right-tag-list a").map(function(row) { return row.text; }),summary:first(info.html,"p.fullcontent, .fullcontent").text,
        coverUrl:image.attrs.src ? ffAbsolute(doc.url,image.attrs.src) : undefined,status:status.indexOf("ongoing")>=0 ? "ongoing" : status.indexOf("completed")>=0 ? "completed" : "unknown"};
}
function getChapters(url) {
    var doc=ffDocument(url), here=CONFIG.variant==="mangahere";
    return nodes(doc.body,"ul.detail-main-list li a").map(function(row) {
        if (!row.attrs.href) throw new Error("Chapter identity absent");
        return {url:ffIdentity(ffAbsolute(doc.url,row.attrs.href)),name:first(row.html,here ? "p.title3" : ".detail-main-list-main p").text};
    });
}
function getPages(url) {
    var here=CONFIG.variant==="mangahere", mobile=here ? CONFIG.baseUrl.replace("https://www.","https://m.") : CONFIG.baseUrl.replace("https://","https://m.");
    var path=ffIdentity(url).replace("/manga/","/roll_manga/");
    if (here) path=path.slice(0,path.lastIndexOf("/"))+"/";
    var target=ffAbsolute(mobile+"/",path), headers={Cookie:here ? "isAdult=1" : "readway=2; isAdult=1",Referer:mobile+"/"};
    var response=miyomi.request(target,"GET",headers,null), finalUrl=response.finalUrl || target;
    if (!response.ok) throw new Error(here && response.status===404 ? "Mangahere chapter absent from mobile reader; desktop fallback unsupported" : response.error || "HTTP "+response.status);
    if (!/^\/roll_manga\//.test(ffIdentity(finalUrl))) throw new Error("Mobile reader redirected; unsupported chapter/session");
    var images=nodes(response.body,here ? "img[data-original]" : "#viewer img");
    if (!images.length) throw new Error("Mobile reader images absent; desktop fallback unsupported");
    return images.map(function(row) { if (!row.attrs["data-original"]) throw new Error("Mobile image URL absent"); return {url:ffAbsolute(finalUrl,row.attrs["data-original"]),headers:{Referer:mobile+"/"}}; });
}
