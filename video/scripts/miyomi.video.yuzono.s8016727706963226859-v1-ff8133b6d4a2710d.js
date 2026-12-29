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

var CONFIG = {"baseUrl":"https://www.xvideos.com","language":"all","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Yuzono Xvideos.kt; neutral fixtures, no remote scripts evaluated.
 */
function xvDocument(url) { return requestText(absolute(CONFIG.baseUrl+"/",url)); }
function xvCatalog(query,page) {
    var url=query.trim() ? "/?k="+encodeURIComponent(query)+"&p="+(page-1) : page===1 ? "/" : "/new/"+(page-1);
    var doc=xvDocument(url), items=[];
    nodes(doc.body,"div#main div#content div.mozaique.cust-nb-cols > div.thumb-block").forEach(function(row) {
        var title=first(row.html,"div.thumb-under p.title a");
        if (!title.html && !title.text) return;
        var href=first(row.html,"div.thumb-inside div.thumb a").attrs.href;
        if (!href) throw new Error("Video URL absent");
        var path=absolute(doc.url,href).replace(/^https:\/\/[^/]+/,"").split("/").filter(function(segment) { return !!segment; });
        if (path.length>2 && path[0].indexOf("video.")===0) path=[path[0],path[path.length-1]];
        var image=first(row.html,"div.thumb-inside div.thumb a img").attrs["data-src"];
        items.push({url:"/"+path.join("/"),title:first(title.html.replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g,""),"body").text,coverUrl:image ? absolute(doc.url,image) : undefined});
    });
    return {items:items,hasNextPage:nodes(doc.body,"a.no-page.next-page").length>0};
}
function getPopular(page) { return xvCatalog("",page); }
function getLatest(page) { throw new Error("Latest is not supported by this upstream source"); }
function search(query,page) { return xvCatalog(query,page); }
function getDetails(url) {
    var doc=xvDocument(url), title=first(doc.body,"h2.page-title");
    if (!title.text) throw new Error("Video details absent");
    return {url:url,title:first(title.html.replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g,""),"body").text,summary:"",status:"completed",
        author:first(doc.body,"div.video-metadata li.main-uploader span.name").text,
        artist:nodes(doc.body,"div.video-metadata li.model span.name").map(function(row) { return row.text; }).join(", "),
        genres:nodes(doc.body,"div.video-metadata a.is-keyword").map(function(row) { return row.text; })};
}
function getEpisodes(url) { return [{url:url,name:"Video"}]; }
function getStreams(url) {
    var doc=xvDocument(url), script=first(doc.body,"script:containsData(html5player.setVideoUrl)").html, result=[];
    [["Low","setVideoUrlLow"],["HLS","setVideoHLS"],["High","setVideoUrlHigh"]].forEach(function(pair) {
        var marker="html5player."+pair[1]+"('", at=script.indexOf(marker);
        if(at<0) return;
        var stream=script.slice(at+marker.length).split("')")[0];
        if(stream) result.push({url:absolute(doc.url,stream),label:pair[0],headers:{Referer:doc.url}});
    });
    var quality=miyomi.getPref("preferred_quality") || "HLS";
    return result.sort(function(a,b) { return (b.label===quality ? 1 : 0)-(a.label===quality ? 1 : 0); });
}
