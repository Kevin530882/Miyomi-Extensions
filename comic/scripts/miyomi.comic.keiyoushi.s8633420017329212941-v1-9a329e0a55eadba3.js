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

var CONFIG = {"baseUrl":"https://cosplayrule34.com","language":"all","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi CosplayRule34.kt and Dto.kt.
 * Modified: refetch public post constants instead of native chapter memo; no remote code execution.
 */
function crDocument(url) { return requestText(absolute(CONFIG.baseUrl+"/",url)); }
function crCatalog(query,page,popular) {
    var path=query.trim() ? "/search/"+encodeURIComponent(query.trim()) : popular ? "/top" : "/";
    var device="desktop", url=CONFIG.baseUrl+path+"?page="+page+"&device="+device;
    var doc=crDocument(url);
    function items(html) { return nodes(html,"div.grid-item:has(a[href^=/post/])").map(function(row) {
        var link=first(row.html,"a[href^=/post/]"), cover=/url\((.+?)\)/.exec(row.attrs.style || "");
        return {url:link.attrs.href.split("/").pop(),title:link.text,coverUrl:cover ? absolute(doc.url,cover[1]) : undefined};
    }); }
    var rows=items(doc.body), href=first(doc.body,"a.next").attrs.href || "", next=href.slice(-(String(page+1).length+5))==="page="+(page+1);
    if (next && page>1 && rows.length) {
        var firstPage=crDocument(CONFIG.baseUrl+path+"?page=1&device="+device);
        next=rows.length>=items(firstPage.body).length;
    }
    return {items:rows,hasNextPage:next && rows.length>0};
}
function getPopular(page) { return crCatalog("",page,true); }
function getLatest(page) { return crCatalog("",page,false); }
function search(query,page) { return crCatalog(query,page,false); }
function crPost(id) {
    if (!/^\d+$/.test(id)) throw new Error("Invalid gallery ID");
    var doc=crDocument("/post/"+id), script=first(doc.body,"script:containsData(const albumId)").html, constants={}, match;
    var expression=/const (\w+) = ("(?:[^"\\]|\\.)*"|\d+);/g;
    while ((match=expression.exec(script))) constants[match[1]]=JSON.parse(match[2]);
    ["albumId","ownerId","totalPhotos","download","downloadId","title"].forEach(function(key) { if (constants[key]===undefined) throw new Error("Gallery constant absent: "+key); });
    return {document:doc,constants:constants};
}
function crUnique(rows) { var result=[]; rows.forEach(function(row) { if(row.text && result.indexOf(row.text)<0) result.push(row.text); }); return result; }
function getDetails(id) {
    var post=crPost(id), data=post.constants;
    return {url:id,title:String(data.title).replace(/\s{2,}/g," "),coverUrl:CONFIG.baseUrl+"/images/albums/"+data.ownerId+"/"+data.albumId+".webp",
        author:crUnique(nodes(post.document.body,"a.btn[href^=/model/]")).join(", "),genres:crUnique(nodes(post.document.body,"a.btn[href^=/cosplay/], a.btn[href^=/fandom/]")),summary:first(post.document.body,".accordion-body").text,status:"completed"};
}
function getChapters(id) { crPost(id); return [{url:id,name:"Gallery"}]; }
function getPages(id) {
    var post=crPost(id), data=post.constants;
    var response=miyomi.request(CONFIG.baseUrl+"/cms/load-more-photos.php","POST",{"Content-Type":"application/json","X-Requested-With":"XMLHttpRequest",Referer:post.document.url},JSON.stringify({album_id:String(data.albumId),owner_id:String(data.ownerId),download:Number(data.download),download_id:Number(data.downloadId),offset:0,limit:Number(data.totalPhotos)}));
    if (!response.ok) throw new Error(response.error || "HTTP "+response.status);
    var photos=JSON.parse(response.body).photos;
    if (!Array.isArray(photos)) throw new Error("Gallery photos absent");
    return photos.map(function(photo) { var link=first(photo.html,"a[data-fancybox]").attrs.href; return link ? absolute(CONFIG.baseUrl+"/",link) : null; }).filter(function(url) { return !!url; })
        .sort(function(a,b) { return a.length-b.length || (a<b ? -1 : a>b ? 1 : 0); }).map(function(url) { return {url:url}; });
}
