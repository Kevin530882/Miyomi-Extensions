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

var CONFIG = {"baseUrl":"https://vortexscans.org","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi Iken.kt, Dto.kt and VortexScans.kt.
 * Modified: SDK v1; preserve slug#id title and /series/.../chapter#id units.
 * Requests are bounded; no locked chapters, novel substitution or view writes.
 */
function vxApi(path) { return requestJSON(CONFIG.baseUrl.replace("https://","https://api.")+"/api/"+path); }
function vxNovelIds() {
    var ids={};
    for (var page=1;page<=20;page++) {
        var data=vxApi("posts?page="+page+"&perPage=100");
        data.novelPosts.forEach(function(item) { ids[String(item.id)]=true; });
        if (!data.novelPosts.length || Object.keys(ids).length>=data.novelTotalCount) return ids;
    }
    throw new Error("Vortex novel catalogue exceeds bounded request budget");
}
function vxNovel(item) { return item.isNovel===true || (item.seriesType || "").toLowerCase()==="novel"; }
function vxItem(item) { return {url:item.slug+"#"+item.id,title:item.postTitle,coverUrl:item.featuredImage || undefined}; }
function vxCatalog(page,query,order) {
    if (page<1 || page>20) throw new Error("Vortex catalogue page exceeds bounded replay budget");
    var novels=vxNovelIds(), logical=0;
    for (var sourcePage=1;sourcePage<=40;sourcePage++) {
        var data=vxApi("query?perPage=18&searchTerm="+encodeURIComponent(query.trim())+"&orderBy="+order+"&page="+sourcePage);
        var items=data.posts.filter(function(item) { return !vxNovel(item) && !novels[String(item.id)]; }).map(vxItem), more=data.totalCount>sourcePage*18;
        if (items.length || !more) logical++;
        if (logical===page || !more) return {items:logical===page ? items : [],hasNextPage:logical===page && more};
    }
    throw new Error("Vortex novel-only page skips exceed bounded request budget");
}
function getPopular(page) { return vxCatalog(page,"","totalViews"); }
function getLatest(page) { return vxCatalog(page,"","lastChapterAddedAt"); }
function search(query,page) { return vxCatalog(page,query,"lastChapterAddedAt"); }
function vxDetails(url) {
    var slug=url.split("#")[0];
    if (!slug || slug.indexOf("/")>=0) throw new Error("Vortex native title slug#id required");
    var data=vxApi("post?postSlug="+encodeURIComponent(slug));
    if (!data.post || vxNovel(data.post)) throw new Error("Vortex title absent or novel unsupported");
    return data;
}
function getDetails(url) {
    var data=vxDetails(url).post, result=vxItem(data);
    result.url=url; result.author=data.author || undefined; result.artist=data.artist || undefined; result.summary=cleanDescription(data.postContent || "");
    result.genres=(data.genres || []).map(function(item) { return item.name; });
    if (/^(MANGA|MANHUA|MANHWA)$/.test(data.seriesType || "")) result.genres.unshift(data.seriesType.toLowerCase().replace(/^./,function(c) { return c.toUpperCase(); }));
    result.status=data.seriesStatus==="COMPLETED" ? "completed" : /^(ONGOING|MASS_RELEASED)$/.test(data.seriesStatus || "") ? "ongoing" : "unknown";
    return result;
}
function vxLocked(chapter) { return chapter.isLocked===true || chapter.isTimeLocked===true || (chapter.chapterPurchased!==true && (chapter.price || 0)!==0); }
function getChapters(url) {
    var data=vxDetails(url), chapters=data.post.chapters || [], slug=url.split("#")[0];
    if (data.totalChapterCount!=null && data.totalChapterCount>chapters.length) {
        var full=vxApi("chapters?postId="+encodeURIComponent(data.post.id)).post.chapters;
        if (full.length>chapters.length) chapters=full;
        if (chapters.length<data.totalChapterCount) throw new Error("Vortex chapter catalogue incomplete; refresh source");
    }
    return chapters.filter(function(item) { return !vxLocked(item); }).map(function(item) { return {url:"/series/"+slug+"/"+item.slug+"#"+item.id,name:"Chapter "+item.number+(item.title ? " - "+item.title : "")}; });
}
function getPages(url) {
    var match=/^\/series\/([^/#]+)\/([^/#]+)#(\d+)$/.exec(url);
    if (!match) throw new Error("Vortex native chapter identity required; refresh chapters");
    var path=url.split("#")[0], doc=requestText(CONFIG.baseUrl+path), images=nodes(doc.body,"img[data-reader-page-image], .comic-images-wrapper img");
    if (!images.length) throw new Error("Vortex public reader images absent; locked/challenged chapters unsupported");
    return images.map(function(row) { if (!row.attrs.src) throw new Error("Vortex image source absent"); return {url:absolute(doc.url,row.attrs.src)}; });
}
