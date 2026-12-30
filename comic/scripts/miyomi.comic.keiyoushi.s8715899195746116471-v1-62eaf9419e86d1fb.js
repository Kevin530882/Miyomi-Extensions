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

var CONFIG = {"baseUrl":"https://coomer.st","language":"all","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi Kemono.kt/Dto.kt and Coomer.kt.
 * Creator catalogue is streamed/projected by the host. Native default window:
 * first 50 posts; ZIPs/favorites/login and extended metadata are omitted.
 */
function coRequest(path) { return requestJSON(CONFIG.baseUrl+"/api/v1"+path,{Accept:"text/css"}); }
function coService(value) { return value==="onlyfans" ? "OnlyFans" : value.charAt(0).toUpperCase()+value.slice(1); }
function coCreator(item) { return {url:"/"+item.service+"/user/"+item.id,title:item.name,author:coService(item.service),coverUrl:CONFIG.baseUrl.replace("//","//img.")+"/icons/"+item.service+"/"+item.id}; }
function coCatalog(query,page,order) {
    if (typeof miyomi.getCapabilities!=="function" || miyomi.getCapabilities().indexOf("creatorCatalogue")<0) throw new Error("Update Miyomi: Coomer requires creatorCatalogue support");
    var result=miyomi.creatorCatalogue(CONFIG.baseUrl+"/api/v1/creators",query,page,order);
    if (result.error) throw new Error(result.error);
    return {items:result.items.map(coCreator),hasNextPage:result.hasNextPage};
}
function getPopular(page) { return coCatalog("",page,"popular"); }
function getLatest(page) { return coCatalog("",page,"updated"); }
function search(query,page) { return coCatalog(query,page,"popular"); }
function coPath(url) {
    var match=/^\/([^/]+)\/user\/([^/]+)(?:\/post\/([^/]+))?$/.exec(url);
    if (!match || match[1]==="discord") throw new Error("Unsupported Coomer native creator/post identity");
    return match;
}
function coName(post) {
    if (post.title && post.title.trim()) return post.title.trim();
    var date=Date.parse(post.published || post.added || post.edited || "");
    if (isNaN(date)) return "Post from unknown date";
    var d=new Date(date), pad=function(n) { return (n<10 ? "0" : "")+n; };
    return "Post from "+d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+" at "+pad(d.getHours())+":"+pad(d.getMinutes())+":"+pad(d.getSeconds());
}
function coFiles(post) {
    var seen={};
    return (post.file ? [post.file] : []).concat(post.attachments || []).filter(function(item) {
        if (!item.path || !/\.(png|jpe?g|gif|webp)$/i.test(item.path) || seen[item.path]) return false;
        seen[item.path]=true; return true;
    });
}
function coPost(url) {
    var data=coRequest(url), post=data.post || data, servers={};
    (data.previews || []).concat(data.attachments || []).forEach(function(item) { if (item.path && item.server) servers[item.path]=item.server; });
    (post.file ? [post.file] : []).concat(post.attachments || []).forEach(function(item) { if (!item.server) item.server=servers[item.path]; });
    return post;
}
function getDetails(url) {
    var match=coPath(url), profile=coRequest("/"+match[1]+"/user/"+match[2]+"/profile"), result=coCreator(profile);
    result.url=url; result.status="unknown";
    if (match[3]) {
        var post=coPost(url); result.title=coName(post); result.author=profile.name; result.summary=cleanDescription(post.content || post.substring || "");
        var files=coFiles(post); if (files.length) result.coverUrl=CONFIG.baseUrl.replace("//","//img.")+"/thumbnail/data"+files[0].path;
    }
    return result;
}
function getChapters(url) {
    var match=coPath(url), posts=match[3] ? [coPost(url)] : coRequest(url+"/posts?o=0");
    var result=posts.filter(function(post) { return coFiles(post).length>0 || nodes(post.content || post.substring || "","img[src^=/]").length>0 || (post.substring || "").indexOf("data-image-container")>=0; }).map(function(post) {
        return {url:"/"+post.service+"/user/"+post.user+"/post/"+post.id,name:match[3] ? "Post" : coName(post)};
    });
    return result.map(function(item,index) { item.number=result.length-index; return item; });
}
function getPages(url) {
    if (!coPath(url)[3]) throw new Error("Coomer chapter must be a native post path");
    var post=coPost(url), img=CONFIG.baseUrl.replace("//","//img.");
    var pages=nodes(post.content || "","img[src^=/]").map(function(row) { return {url:CONFIG.baseUrl+"/data"+row.attrs.src}; });
    coFiles(post).forEach(function(item) {
        var image=item.server && post.has_full!==false ? item.server.replace(/\/$/,"")+"/data"+item.path : item.temp_url || img+"/thumbnail/data"+item.path;
        pages.push({url:image});
    });
    if (!pages.length) throw new Error("Coomer post has no supported images; ZIP/video-only posts unsupported");
    return pages;
}
