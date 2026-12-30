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

var CONFIG = {"baseUrl":"https://toontop.io","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi MangaKSource.kt, Dto.kt and ToonTop.kt.
 * Modified: synchronous SDK v1; re-resolve API id from title JSON per request.
 */
function ttApi() { return CONFIG.baseUrl.replace("https://","https://api."); }
function ttDocument(url) { return requestText(absolute(CONFIG.baseUrl+"/",url.replace(/#.*$/,""))); }
function ttData(doc) {
    var script=first(doc.body,"script#__NEXT_DATA__");
    if (!script.html) throw new Error("ToonTop Next.js JSON absent");
    var data=JSON.parse(script.html);
    if (!data.props || !data.props.pageProps) throw new Error("ToonTop pageProps absent");
    return data.props.pageProps;
}
function ttCatalog(page,sort,query) {
    var url=ttApi()+"/titles/search?page="+page+"&limit=24";
    if (sort) url+="&sort="+sort;
    if (query && query.trim()) url+="&q="+encodeURIComponent(query.trim().slice(0,50));
    var excluded=miyomi.getPref("pref_blacklist");
    if (excluded && excluded.length) url+="&exclude="+encodeURIComponent(excluded.join(","));
    var data=requestJSON(url).data;
    return {items:data.items.map(function(item) { return {url:"/"+item.slug,title:item.name,coverUrl:item.cover || undefined}; }),hasNextPage:data.pagination.has_next===true};
}
function getPopular(page) { return ttCatalog(page,"views_today",""); }
function getLatest(page) { return ttCatalog(page,"latest",""); }
function search(query,page) { return ttCatalog(page,"",query); }
function getDetails(url) {
    var doc=ttDocument(url), data=ttData(doc).initialManga;
    if (!data || !data.name) throw new Error("ToonTop title JSON absent");
    var genres=[], entries=(data.demographics || []).concat(data.formats || [],data.genres || []);
    if (data.type && data.type.name!=="other") genres.push(data.type.name.replace(/^./,function(c) { return c.toUpperCase(); }));
    if (miyomi.getPref("pref_include_tags")===true) entries=entries.concat(data.tags || []);
    entries.forEach(function(item) { if (genres.map(function(s) { return s.toLowerCase(); }).indexOf(item.name.toLowerCase())<0) genres.push(item.name); });
    if (!genres.length) nodes(doc.body,"a[href^=/genres/]").forEach(function(row) { if (row.text && genres.indexOf(row.text)<0) genres.push(row.text); });
    return {url:url,title:data.name,coverUrl:data.cover || undefined,summary:data.summary || "",author:(data.authors || []).map(function(item) { return item.name; }).join(", "),artist:(data.artists || []).map(function(item) { return item.name; }).join(", "),genres:genres,
        status:data.status==="ongoing" ? "ongoing" : data.status==="completed" ? "completed" : "unknown"};
}
function getChapters(url) {
    var doc=ttDocument(url), data=ttData(doc).initialManga;
    if (!data || !data.id) throw new Error("ToonTop title API id absent");
    var path=url.replace(/^https:\/\/[^/]+/,"").replace(/#.*$/,"").split("/"), slug=path[1]==="titles" ? (path[2] || "").replace(/^[^-]+-/,"") : path[1];
    if (!slug) throw new Error("ToonTop title slug absent");
    var chapters=requestJSON(ttApi()+"/titles/"+encodeURIComponent(data.id)+"/chapters?cv="+Date.now()).data.chapters;
    return chapters.map(function(item) { return {url:"/"+slug+"/"+item.slug,name:item.name}; });
}
function getPages(url) {
    var data=ttData(ttDocument(url)).initialChapter, images=data && data.images && data.images.length ? data.images : data && data.pages ? data.pages.map(function(item) { return item.url; }) : [];
    if (!images.length) throw new Error("ToonTop chapter images absent");
    return images.map(function(url) { if (!/^https:\/\//.test(url)) throw new Error("ToonTop image HTTPS URL required"); return {url:url,headers:{Referer:CONFIG.baseUrl+"/"}}; });
}
