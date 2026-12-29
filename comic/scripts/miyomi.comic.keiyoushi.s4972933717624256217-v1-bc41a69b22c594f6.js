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

var CONFIG = {"baseUrl":"https://comick.live","language":"all","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi Comick.kt and Dto.kt.
 * Modified: persisted bounded cursor records survive SDK v1 execution contexts.
 */
function ckJSON(path) { return requestJSON(CONFIG.baseUrl+path,{"X-Requested-With":"XMLHttpRequest"}); }
function ckBrowse(row) { if (!row.slug || !row.title) throw new Error("Comick catalogue fields absent"); return {url:row.slug,title:row.title,coverUrl:row.default_thumbnail}; }
function getPopular(page) {
    var days=page===1 ? 7 : page===2 ? 30 : page===3 ? 90 : 7;
    var data=ckJSON("/api/comics/top?day="+days+"&type="+(page<4 ? "follow" : "most_follow_new"));
    return {items:data.data.map(ckBrowse),hasNextPage:page<4};
}
function ckCursor(kind,query,page) {
    var key="__comick_cursor_"+kind, previous=miyomi.getPref(key), url;
    if (kind==="latest") url="/api/chapters/latest?order=new&page="+page;
    else {
        if (query.trim() && query.trim().length<3) throw new Error("Query must be at least 3 characters");
        url="/api/search?order_by=created_at&order_direction=desc&showAll=false&exclude_mylist=false&type=comic"+(query.trim() ? "&q="+encodeURIComponent(query.trim()) : "");
    }
    if (page>1) {
        if (!previous || previous.query!==query || previous.page!==page-1 || !previous.cursor) throw new Error("Load this catalogue from page 1 before requesting page "+page);
        url+="&cursor="+encodeURIComponent(previous.cursor);
    }
    var data=ckJSON(url);
    if (!Array.isArray(data.data)) throw new Error("Comick catalogue absent");
    miyomi.setPref(key,{query:query,page:page,cursor:data.next_cursor || null});
    return {items:data.data.map(ckBrowse),hasNextPage:!!data.next_cursor};
}
function getLatest(page) { return ckCursor("latest","",page); }
function search(query,page) { return ckCursor("search",query,page); }
function ckData(path,selector) {
    var doc=requestText(absolute(CONFIG.baseUrl+"/",path)), data=first(doc.body,selector).html;
    if (!data) throw new Error("Comick embedded data absent");
    return JSON.parse(data);
}
function getDetails(slug) {
    var data=ckData("/comic/"+slug,"#comic-data"), genres=[], origin={jp:"Manga",kr:"Manhwa",cn:"Manhua"}[String(data.country || "").toLowerCase()];
    if(origin) genres.push(origin);
    if(data.content_rating==="suggestive") genres.push("Content Rating: Suggestive");
    if(data.content_rating==="erotica") genres.push("Content Rating: Erotica");
    if(data.demographic_name) genres.push(data.demographic_name.charAt(0).toUpperCase()+data.demographic_name.slice(1));
    (data.md_comic_md_genres || []).forEach(function(row) { genres.push(row.md_genres.name); });
    if (!data.slug || !data.title) throw new Error("Comick detail fields absent");
    return {url:data.slug,title:data.title,coverUrl:data.default_thumbnail,author:(data.authors || []).map(function(row) { return row.name; }).join(", "),artist:(data.artists || []).map(function(row) { return row.name; }).join(", "),summary:cleanDescription(data.parsed || ""),genres:genres,
        status:data.status===1 ? "ongoing" : data.status===2 && data.translation_completed ? "completed" : "unknown"};
}
function getChapters(slug) {
    var languages=miyomi.getPref("language_whitelist");
    if (!Array.isArray(languages)) languages=["en"];
    var query=languages.length===1 ? "?lang="+encodeURIComponent(languages[0]) : "", chapters=[], last=1;
    for(var page=1;page<=last;page++) {
        var data=ckJSON("/api/comics/"+encodeURIComponent(slug)+"/chapter-list"+query+(page>1 ? (query ? "&" : "?")+"page="+page : ""));
        if (!Array.isArray(data.data) || !data.pagination || !(data.pagination.last_page>=1)) throw new Error("Comick chapter pagination absent");
        last=data.pagination.last_page;
        if (last>100) throw new Error("Comick chapter list exceeds SDK request budget");
        chapters=chapters.concat(data.data);
    }
    return chapters.filter(function(row) { return !languages.length || languages.indexOf(row.lang)>=0; }).map(function(row) {
        var name=(row.vol ? "Vol. "+row.vol+" " : "")+"Ch. "+row.chap+(row.title ? ": "+row.title : "");
        var unit={url:"/comic/"+slug+"/"+row.hid+"-chapter-"+row.chap+"-"+row.lang,name:name,scanlator:(row.group_name || []).join(", ")};
        if (row.chap && isFinite(Number(row.chap))) unit.number=Number(row.chap);
        return unit;
    });
}
function getPages(url) {
    var data=ckData(url,"#sv-data");
    if (!data.chapter || !Array.isArray(data.chapter.images)) throw new Error("Comick reader data absent");
    return data.chapter.images.map(function(image) { return {url:absolute(CONFIG.baseUrl+"/",image.url)}; });
}
