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

var CONFIG = {"baseUrl":"https://www.mangagoku.com","language":"en","variant":"mangakakalot"};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi MangaBox.kt, Dto.kt, Mangakakalot.kt and Manganato.kt.
 * Modified: modern pinned mirrors only; default unmerged pages, no binary CDN retry interceptor.
 */
function mbDocument(url) { return requestText(absolute(CONFIG.baseUrl+"/",url)); }
function mbSlug(url,title) {
    var slug=url.replace(/[?#].*$/,"").split("/").pop();
    if(CONFIG.variant==="mangakakalot" && /^[a-z]{2}\d+$/.test(slug)) {
        if(!title) throw new Error("Refresh this legacy title before loading chapters");
        slug=title.toLowerCase().replace(/[^a-z0-9\s-]/g,"").trim().replace(/[\s-]+/g,"-").replace(/^-|-$/g,"");
    }
    if(!slug) throw new Error("MangaBox slug absent");
    return slug;
}
function mbCatalog(kind,query,page) {
    var path=query.trim() ? "/search?q="+encodeURIComponent(query.trim())+"&page="+page : "/manga-list/"+(kind==="popular" ? "hot-manga" : "latest-manga")+"?page="+page;
    var doc=mbDocument(path);
    return {items:nodes(doc.body,"div.grid > div.group").map(function(row) {
        var link=first(row.html,"h3 a"), image=first(row.html,"img").attrs.src;
        if(!link.attrs.href) throw new Error("MangaBox title URL absent");
        return {url:"/manga/"+mbSlug(link.attrs.href,link.text),title:link.text,coverUrl:image ? absolute(doc.url,image) : undefined};
    }),hasNextPage:nodes(doc.body,"nav[aria-label=Pagination] a[aria-label*=Next], nav[aria-label=Pagination] a:contains(Next)").length>0};
}
function getPopular(page) { return mbCatalog("popular","",page); }
function getLatest(page) { return mbCatalog("latest","",page); }
function search(query,page) { return mbCatalog("search",query,page); }
function mbCheckLegacy(url) {
    if(CONFIG.variant==="manganelo" && /^https:\/\/(?:chapmanganato\.to|manganato\.com|readmanganato\.com)\//.test(url)) throw new Error('Migrate this entry from "Manganato" to "Manganato" to continue reading');
}
function getDetails(url) {
    mbCheckLegacy(url);
    var doc=mbDocument("/manga/"+mbSlug(url)), root=first(doc.body,"div.relative.overflow-hidden:has(h1)"), title=first(root.html,"h1, h2").text;
    if(!title) throw new Error(first(doc.body,"body").text.indexOf("REDIRECT :")===0 ? "Source URL has changed" : "MangaBox details absent");
    var image=first(doc.body,"div.relative.overflow-hidden:has(h1) img").attrs.src;
    var status=first(root.html,"aside span:containsOwn(Status) + span").text;
    var description=first(doc.body,"div.prose-summary").html.replace(/<h2[^>]*>[\s\S]*?<\/h2>/g,"");
    return {url:"/manga/"+mbSlug(doc.url,title),title:title,author:nodes(root.html,"aside span:containsOwn(Author) + span").map(function(row) { return row.text; }).join(", "),
        genres:nodes(root.html,"a[href^=/genre/]").map(function(row) { return row.text; }),coverUrl:image ? absolute(doc.url,image) : undefined,summary:cleanDescription(description),status:status.indexOf("Ongoing")>=0 ? "ongoing" : status.indexOf("Completed")>=0 ? "completed" : "unknown"};
}
function getChapters(url) {
    mbCheckLegacy(url);
    var slug=mbSlug(url), response=miyomi.request(CONFIG.baseUrl+"/api/manga/"+encodeURIComponent(slug)+"/chapters?limit=-1","GET",{"X-Requested-With":"XMLHttpRequest",Referer:absolute(CONFIG.baseUrl+"/",url)},null);
    if(!response.ok) throw new Error(response.error || "HTTP "+response.status);
    var data=JSON.parse(response.body);
    if(!data.success) return [];
    var seen={};
    return ((data.data || {}).chapters || []).filter(function(row) {
        if (!row.chapter_slug || !row.chapter_name || seen[row.chapter_slug]) return false;
        seen[row.chapter_slug]=true; return true;
    }).map(function(row) {
        var unit={url:CONFIG.baseUrl+"/manga/"+slug+"/"+row.chapter_slug,name:row.chapter_name,scanlator:CONFIG.baseUrl.replace(/^https:\/\//,"")};
        if(typeof row.chapter_num==="number" && isFinite(row.chapter_num)) unit.number=row.chapter_num;
        return unit;
    });
}
function mbArray(text,name) {
    var match=new RegExp(name+"\\s*=\\s*\\[([^\\]]+)]").exec(text);
    if(!match) return [];
    return JSON.parse("["+match[1]+"]").map(function(url) { return url.replace(/\/$/,""); });
}
function getPages(url) {
    var doc=mbDocument(url), images;
    if(nodes(doc.body,"div[data-page]").length) images=nodes(doc.body,"div[data-page] > img").map(function(row) { return absolute(doc.url,row.attrs.src); });
    else {
        var script=nodes(doc.body,"script:containsData(cdns =)").map(function(row) { return row.html; }).join("\n"), cdns=mbArray(script,"cdns").concat(mbArray(script,"backupImage")), paths=mbArray(script,"chapterImages");
        if(cdns.length && paths.length) images=paths.map(function(path) { return absolute(cdns[0]+"/","/"+path.replace(/^\/+/,"")); });
        else images=nodes(doc.body,"div.container-chapter-reader > img").map(function(row) { return absolute(doc.url,row.attrs.src); });
    }
    if(!images.length) throw new Error("MangaBox reader images absent");
    return images.map(function(url) { return {url:url}; });
}
