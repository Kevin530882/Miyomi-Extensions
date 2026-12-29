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

var CONFIG = {"baseUrl":"https://manga18fx.com","language":"all","options":{"directoryPath":"manga","pageSegment":false,"rawPath":"manhwa-raw","searchParam":"q","showRaw":false,"trailingSlash":false},"variant":"manga18fx"};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi YiiMadara and explicitly reviewed subclasses.
 * Modified: SDK v1; new chapter lists retain native path identities, legacy memo-only chapters require refresh.
 */
function ymDocument(url) { return requestText(absolute(CONFIG.baseUrl+"/",url)); }
function ymIdentity(url) { return url.replace(/^https?:\/\/[^/]+/,""); }
function ymImage(row,base) { var image=row.attrs["data-src"] || row.attrs.src; return image ? absolute(base,image) : undefined; }
function ymListUrl(path,page) { return "/"+path+"/"+(CONFIG.options.pageSegment ? "page/" : "")+page+(CONFIG.options.trailingSlash ? "/" : ""); }
function ymCatalog(kind,query,page) {
    var url, rawListing=false;
    if (query.trim()) url="/search"+(CONFIG.options.trailingSlash ? "/" : "")+"?"+(CONFIG.options.searchParam || "q")+"="+encodeURIComponent(query.replace(/'/g,"\u2019"))+"&page="+page;
    else if (CONFIG.variant === "manga18fx") url=kind === "popular" ? "/hot-manga?page="+page : ymListUrl("page",page);
    else {
        var path=CONFIG.options.directoryPath || "manga";
        url=ymListUrl(path,page)+(kind === "popular" ? "?orderby=trending" : "");
        rawListing=path===CONFIG.options.rawPath;
    }
    var doc=ymDocument(url);
    var items=nodes(doc.body,"div.page-item, div.page-item-detail, div.home-item, div.manga-item").map(function(row) {
        var link=first(row.html,"h3 a");
        if (!link.attrs.href) throw new Error("YiiMadara title link absent");
        return {url:ymIdentity(absolute(doc.url,link.attrs.href)),title:link.text,coverUrl:ymImage(first(row.html,"img"),doc.url)};
    }).filter(function(row) {
        if (CONFIG.options.showRaw || rawListing || (CONFIG.language !== "en" && CONFIG.language !== "ko")) return true;
        var raw=/-raw$/.test(row.url.replace(/\/$/,"")) || / raw$/i.test(row.title);
        return CONFIG.language === "ko" ? raw : !raw;
    });
    return {items:items,hasNextPage:nodes(doc.body,"#blog-pager li.next a").length>0};
}
function getPopular(page) { return ymCatalog("popular","",page); }
function getLatest(page) { return ymCatalog("latest","",page); }
function search(query,page) { return ymCatalog("search",query,page); }
function ymInfo(html,label) {
    var rows=nodes(html,".post-content_item");
    for(var n=0;n<rows.length;n++) {
        if (first(rows[n].html,".summary-heading, b").text.toLowerCase().indexOf(label.toLowerCase()) !== 0) continue;
        var content=nodes(rows[n].html,".summary-content");
        if (!content.length) content=nodes(rows[n].html,"body > :not(b)");
        var links=[];
        content.forEach(function(row) { links=links.concat(nodes(row.html,"a").map(function(link) { return link.text; })); });
        var text=content.map(function(row) { return row.text; }).join(" ");
        return links.length ? links.filter(function(name) { return name && name!=="Updating"; }) : text && text!=="Updating" && text!=="N/A" ? [text] : [];
    }
    var fallback=nodes(html,".minfo");
    for(var m=0;m<fallback.length;m++) if (fallback[m].text.toLowerCase().indexOf(label.toLowerCase())===0) return nodes(fallback[m].html,"i").map(function(row) { return row.text; });
    return [];
}
function getDetails(url) {
    var doc=ymDocument(url), title=first(doc.body,".post-title h1");
    if (!title.text) throw new Error("YiiMadara details absent");
    var heading=title.html.replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g,"");
    var state=ymInfo(doc.body,"Status").join(" ").toLowerCase();
    var description=first(doc.body,".dsct, .ss-manga, .post-content_item .entry-content");
    var paragraphs=nodes(description.html,"p").map(function(row) { return row.text; });
    return {url:url,title:cleanDescription(heading).trim() || title.text,coverUrl:ymImage(first(doc.body,".summary_image img"),doc.url),
        author:ymInfo(doc.body,"Author").join(", "),artist:ymInfo(doc.body,"Artist").join(", "),genres:ymInfo(doc.body,"Genre").concat(ymInfo(doc.body,"Type")),
        summary:paragraphs.length ? paragraphs.join("\n\n") : description.text,status:state==="ongoing" ? "ongoing" : state==="completed" ? "completed" : "unknown"};
}
function getChapters(url) {
    var doc=ymDocument(url);
    return nodes(doc.body,"ul.row-content-chapter li").map(function(row) {
        var link=first(row.html,"a");
        if (!link.attrs.href) throw new Error("YiiMadara chapter link absent");
        return {url:ymIdentity(absolute(doc.url,link.attrs.href)),name:link.text};
    });
}
function getPages(url) {
    if (!/^\//.test(url) && !/^https:\/\//.test(url)) throw new Error("Refresh the chapter list: legacy chapter requires native mangaPath memo");
    var doc=ymDocument(url);
    return nodes(doc.body,".read-content img").map(function(row) { return {url:ymImage(row,doc.url)}; });
}
