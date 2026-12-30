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

var CONFIG = {"baseUrl":"https://asurascans.com","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi AsuraScans.kt/Dto.kt. Public Astro data only;
 * locked/early-access chapters withheld. Binary tile assembly is host-owned.
 */
function asUnwrap(value) {
    if (Array.isArray(value)) {
        if (!value.length || (value.length===1 && typeof value[0]==="number")) return null;
        if (value.length===2 && typeof value[0]==="number") return asUnwrap(value[1]);
        return value.map(asUnwrap);
    }
    if (value && typeof value==="object") { var result={}; Object.keys(value).forEach(function(key) { result[key]=asUnwrap(value[key]); }); return result; }
    return value;
}
function asProp(html,keys) {
    var selector=keys.map(function(key) { return "[props*="+key+"]"; }).join(""), raw=first(html,selector).attrs.props;
    if (!raw) throw new Error("Asura public Astro props absent: "+keys.join(", "));
    return asUnwrap(JSON.parse(raw));
}
function asLocked(chapter) {
    var until=chapter.early_access_until ? Date.parse(chapter.early_access_until) : NaN;
    return chapter.is_premium===true || chapter.is_locked===true || (!isNaN(until) && until>Date.now());
}
function asCatalogue(page,query,sort) {
    var url="https://api.asurascans.com/api/series?offset="+((page-1)*20)+"&limit=20&sort="+sort+"&order=desc";
    if (query.trim()) url+="&search="+encodeURIComponent(query);
    var result=requestJSON(url);
    return {items:(result.data || []).map(function(item) {
        if (item.public_url && /^\/comics\/[^/?#]+$/.test(item.public_url)) miyomi.setPref("asura.publicPath:"+item.slug,item.public_url);
        return {url:"/series/"+item.slug,title:item.title,coverUrl:item.cover || item.coverUrl};
    }),hasNextPage:result.meta.has_more===true};
}
function getPopular(page) { return asCatalogue(page,"","popular"); }
function getLatest(page) { return asCatalogue(page,"","latest"); }
function search(query,page) { return asCatalogue(page,query,"latest"); }
function asTitle(url) {
    if (!url) throw new Error("Asura parent title required; refresh chapters");
    var path=url.replace(/^https?:\/\/[^/]+/,""), match=/\/(?:series|comics)\/([^/]+)/.exec(path), legacy=/^\/manga\/(\d+-)?([^/]+)\/?$/.exec(path);
    var slug=match ? match[1] : legacy ? legacy[2] : path.replace(/^\/+|\/+$/g,"");
    if (!slug || /[/?#]/.test(slug) || slug==="." || slug==="..") throw new Error("Asura native title identity invalid");
    var saved=miyomi.getPref("asura.publicPath:"+slug), path=typeof saved==="string" && /^\/comics\/[^/?#]+$/.test(saved) ? saved : "/comics/"+slug;
    var target=CONFIG.baseUrl+path, headers={Referer:CONFIG.baseUrl+"/"}, response=miyomi.request(target,"GET",headers,null);
    if (!response.ok && /-[a-z0-9]{8}$/.test(path)) response=miyomi.request(target.replace(/-[a-z0-9]{8}$/,""),"GET",headers,null);
    if (!response.ok) throw new Error(response.error || "Asura title HTTP "+response.status);
    var location=asProp(response.body,["publicUrl"]), path=location.publicUrl;
    if (!path || !/^\/comics\/[^/]+$/.test(path)) throw new Error("Asura public title path absent");
    miyomi.setPref("asura.publicPath:"+slug,path);
    return {body:response.body,path:path};
}
function getDetails(url) {
    var doc=asTitle(url), data=asProp(doc.body,["title","description"]);
    return {url:url,title:data.title,coverUrl:data.coverUrl,author:data.author || undefined,artist:data.artist || undefined,
        summary:cleanDescription(data.description || ""),genres:(data.type ? [data.type] : []).concat((data.genres || []).map(function(item) { return item.name; })),
        status:data.status==="ongoing" ? "ongoing" : data.status==="completed" ? "completed" : "unknown"};
}
function getChapters(url) {
    var doc=asTitle(url), list=asProp(doc.body,["chapters"]).chapters || [];
    return list.filter(function(chapter) { return !asLocked(chapter); }).map(function(chapter) {
        var number=String(chapter.number), slug=chapter.series_slug==null ? "null" : chapter.series_slug;
        return {url:"/series/"+slug+"/chapter/"+number,name:"Chapter "+number+(chapter.title ? " - "+chapter.title : ""),number:chapter.number};
    });
}
function getPages(url,mangaUrl) {
    if (typeof miyomi.getCapabilities!=="function" || miyomi.getCapabilities().indexOf("imageTiles")<0) throw new Error("Update Miyomi: Asura requires imageTiles support");
    var match=/^\/series\/([^/]+)\/chapter\/([0-9.]+)$/.exec(url);
    if (!match) throw new Error("Asura native chapter identity required; refresh chapters");
    var parent=mangaUrl || (match[1]!=="null" ? "/series/"+match[1] : ""), doc=asTitle(parent);
    var chapter=(asProp(doc.body,["chapters"]).chapters || []).filter(function(item) { return String(item.number)===match[2]; })[0];
    if (!chapter || asLocked(chapter)) throw new Error("Asura chapter unavailable or locked");
    var page=requestText(CONFIG.baseUrl+doc.path+"/chapter/"+match[2]), images=asProp(page.body,["pages"]).pages || [];
    if (!images.length) throw new Error("Asura public chapter pages absent; authenticated/premium API unsupported");
    return images.map(function(item) {
        var result={url:item.url};
        if (item.tiles && item.tiles.length) result.imageTransform={type:"tiles",columns:item.tile_cols || 4,rows:item.tile_rows || 5,tiles:item.tiles};
        return result;
    });
}
