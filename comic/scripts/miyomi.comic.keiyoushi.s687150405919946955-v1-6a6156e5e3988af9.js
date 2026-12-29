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

var CONFIG = {"baseUrl":"https://manhwa18.net","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi Manhwa18Net.kt and Dto.kt; synchronous SDK v1.
 */
function mnProps(url) {
    var doc=requestText(absolute(CONFIG.baseUrl+"/",url)), data=first(doc.body,"#app").attrs["data-page"];
    if(!data) throw new Error("Manhwa18.net data-page absent");
    var props=JSON.parse(data).props;
    if(!props) throw new Error("Manhwa18.net props absent");
    return props;
}
function mnImage(url) { return url && url.trim() ? absolute(CONFIG.baseUrl+"/",url) : undefined; }
function mnCatalog(query,page,sort) {
    var props=mnProps((query ? "/tim-kiem?q="+encodeURIComponent(query)+"&" : "/manga-list?")+"page="+page+"&sort="+sort);
    var listing=props.paginate || props.popularManga || props.mangas || props.latestManhwaMain;
    if(!listing || !Array.isArray(listing.data)) throw new Error("Manhwa18.net listing absent");
    return {items:listing.data.map(function(row) { return {url:"/manga/"+row.slug,title:row.name,coverUrl:mnImage(row.cover_url || row.thumb_url)}; }),hasNextPage:listing.next_page_url!==null && listing.next_page_url!==undefined};
}
function getPopular(page) { return mnCatalog("",page,"top"); }
function getLatest(page) { return mnCatalog("",page,"update"); }
function search(query,page) { return mnCatalog(query,page,"update"); }
function getDetails(url) {
    var data=mnProps(url).manga;
    if(!data) throw new Error("Manhwa18.net details absent");
    var author=(data.artists || []).map(function(row) { return row.name; }).join(", ");
    return {url:url,title:data.name,summary:cleanDescription(data.pilot || data.description || ""),coverUrl:mnImage(data.cover_url || data.thumb_url),genres:(data.genres || []).map(function(row) { return row.name; }),author:author,artist:author,status:data.status_id===0 ? "ongoing" : data.status_id===1 || data.status_id===2 ? "completed" : "unknown"};
}
function getChapters(url) {
    var props=mnProps(url), slug=props.manga ? props.manga.slug : url.split("/").pop();
    if(!Array.isArray(props.chapters)) throw new Error("Manhwa18.net chapters absent");
    return props.chapters.map(function(row) { return {url:"/manga/"+slug+"/"+row.slug,name:row.name}; });
}
function getPages(url) {
    var content=mnProps(url).chapterContent;
    if(typeof content!=="string") throw new Error("Manhwa18.net chapter content absent");
    return nodes(content,"img").map(function(row) { return mnImage(row.attrs.src || row.attrs["data-src"] || row.attrs["data-lazy-src"]); }).filter(function(url) { return !!url; }).map(function(url) { return {url:url}; });
}
