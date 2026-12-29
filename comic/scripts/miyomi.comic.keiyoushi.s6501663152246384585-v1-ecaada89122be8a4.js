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

var CONFIG = {"baseUrl":"https://www.4khd.com","language":"all","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi FourKHD.kt and Dto.kt.
 * Modified: SDK v1 resolves post slugs instead of retaining native memo fields.
 */
function fkImages(html) {
    var root = first(html,".entry-content.wp-block-post-content, .entry-content").html || html;
    var images = nodes(root,"img[data-src], img[data-lazy-src], img[src]").map(function(row) {
        var attrs = row.attrs, candidates = [attrs["data-src"],attrs["data-lazy-src"],attrs.src];
        for (var n=0;n<candidates.length;n++) if (candidates[n] && /\.(?:jpe?g|png|webp|gif|avif)(?:$|\?)/i.test(candidates[n].trim())) return absolute(CONFIG.baseUrl+"/",candidates[n].trim());
        return null;
    }).filter(function(url) { return !!url; });
    if (!images.length) images = nodes(root,"a[href]").map(function(row) { return row.attrs.href; }).filter(function(url) { return /\.(?:jpe?g|png|webp|gif|avif)(?:$|\?)/i.test(url); }).map(function(url) { return absolute(CONFIG.baseUrl+"/",url); });
    var seen = {};
    return images.filter(function(url) { var key=url.replace(/\?.*$/,""); if(seen[key]) return false; seen[key]=true; return true; });
}
function fkRequest(parameters) {
    var response=miyomi.request(CONFIG.baseUrl+"/index.php?"+parameters.map(function(pair) { return encodeURIComponent(pair[0])+"="+encodeURIComponent(pair[1]); }).join("&"),"GET",{"X-Requested-With":"XMLHttpRequest"},null);
    if (!response.ok) throw new Error(response.error || "HTTP "+response.status);
    return response;
}
function fkMedia(post) {
    if (!post || !post.link || !post.title) throw new Error("4KHD post fields absent");
    var path = post.link.replace(/^https?:\/\/[^/]+/,"").replace(/[?#].*$/,"");
    if (path === "/") return null;
    var embedded=post._embedded || {}, tags=[], terms=embedded["wp:term"] || [];
    terms.forEach(function(group) { group.forEach(function(term) { if(term.name && tags.indexOf(term.name)<0) tags.push(term.name); }); });
    var featured=embedded["wp:featuredmedia"] || [], image=post.jetpack_featured_media_url || (featured[0] || {}).source_url || fkImages((post.content || {}).rendered || "")[0];
    var title=first(post.title.rendered,"body").text.trim();
    if (!title) throw new Error("4KHD title absent");
    return {url:path,title:title,coverUrl:image,status:"completed",genres:tags};
}
function fkCatalog(page,order,query) {
    var args=[["rest_route","/wp/v2/posts"],["page",page],["per_page",20],["_embed",1],["orderby",order]];
    if (query.trim()) args.push(["search",query]);
    var response = fkRequest(args), data=JSON.parse(response.body);
    if (!Array.isArray(data)) data=[data];
    var headers=response.headers || {}, total=page;
    Object.keys(headers).forEach(function(key) { if(key.toLowerCase()==="x-wp-totalpages") total=Number(headers[key]); });
    return {items:data.map(fkMedia).filter(function(row) { return !!row; }),hasNextPage:page<total};
}
function getPopular(page) { return fkCatalog(page,"modified",""); }
function getLatest(page) { return fkCatalog(page,"date",""); }
function search(query,page) { return fkCatalog(page,"date",query); }
function fkPost(url) {
    var id=/[?&]post_id=(\d+)/.exec(url), path=url.replace(/[?#].*$/,"");
    var slug=/\/([^/]+)\.html(?:\/\d+)?\/?$/.exec(path);
    slug=slug ? slug[1] : path.replace(/\/$/,"").split("/").pop().split(".html")[0];
    var args=[["rest_route",id ? "/wp/v2/posts/"+id[1] : "/wp/v2/posts"],["_embed",1]];
    if (!id && slug) args.push(["slug",slug]);
    var post=JSON.parse(fkRequest(args).body);
    if (Array.isArray(post)) post=post[0];
    if (!post) throw new Error("4KHD post absent");
    return post;
}
function getDetails(url) { return fkMedia(fkPost(url)); }
function getChapters(url) { return [{url:fkMedia(fkPost(url)).url,name:"Gallery",number:1}]; }
function getPages(url) { return fkImages((fkPost(url).content || {}).rendered || "").map(function(image) { return {url:image}; }); }
