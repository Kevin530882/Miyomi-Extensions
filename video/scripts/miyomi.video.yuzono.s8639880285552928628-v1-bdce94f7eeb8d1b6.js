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

var CONFIG = {"baseUrl":"https://chineseanime.in","language":"all","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Yuzono AnimeStream, ChineseAnime, Dailymotion and Vatchus.
 * Public Dailymotion/Vatchus only. Protected/password/packed hosters withheld.
 */
function chDoc(url) { return requestText(absolute(CONFIG.baseUrl+"/",url)); }
function chIdentity(url) { return url.replace(/^https:\/\/[^/]+/,""); }
function chImage(row,base) { var image=row.attrs["data-src"] || row.attrs["data-lazy-src"] || (row.attrs.srcset || "").split(" ")[0] || row.attrs.src; return image ? absolute(base,image.split("?resize")[0]) : undefined; }
function chCatalogue(page,query,order) {
    var path=query ? "/page/"+page+"/?s="+encodeURIComponent(query) : "/anime/?page="+page+"&order="+order;
    var doc=chDoc(path);
    return {items:nodes(doc.body,"div.listupd article a.tip").map(function(row) {
        var image=first(row.html,"img"), title=first(row.html,"div.tt, div.ttl"); return {url:chIdentity(absolute(doc.url,row.attrs.href)),title:title.ownText || image.attrs.alt || title.text,coverUrl:chImage(image,doc.url)};
    }),hasNextPage:nodes(doc.body,"div.hpage > a.r").length>0};
}
function getPopular(page) { return chCatalogue(page,"","popular"); }
function getLatest(page) { return chCatalogue(page,"","update"); }
function search(query,page) { return chCatalogue(page,query,""); }
function getDetails(url) {
    var doc=chDoc(url), title=first(doc.body,"h1.entry-title").text, info=first(doc.body,"div.info-content, div.right ul.data"), status=first(info.html,"span:contains(Status)").text.toLowerCase();
    if (!title || !info.html) throw new Error("ChineseAnime title details absent");
    return {url:url,title:title,coverUrl:chImage(first(doc.body,"div.thumb > img, div.limage > img"),doc.url),summary:nodes(doc.body,".entry-content").map(function(row) { return row.text; }).pop() || "",
        genres:nodes(info.html,"div.genxed > a, li:contains(Genre:) a").map(function(row) { return row.text; }),
        author:first(info.html,"span:contains(Fansub) a").text,artist:first(info.html,"span:contains(Studio) a").text,
        status:status.indexOf("completed")>=0 ? "completed" : status.indexOf("ongoing")>=0 ? "ongoing" : "unknown"};
}
function getEpisodes(url) {
    var doc=chDoc(url);
    return nodes(doc.body,"div.eplister > ul > li > a").map(function(row) {
        var number=first(row.html,".epl-num").text;
        return {url:chIdentity(row.attrs.href),name:"Episode "+number,number:parseFloat(number) || 0,scanlator:first(row.html,".epl-sub").text};
    });
}
function chHLS(url,headers,name,subtitles,fmp4) {
    var manifest=requestText(url,headers);
    if (!/^#EXTM3U/.test(manifest.body.trim())) throw new Error("Invalid public HLS manifest");
    if (fmp4 && /#EXT-X-MEDIA:[^\n]*TYPE=AUDIO/.test(manifest.body)) throw new Error("fMP4 with separate audio needs unsupported native manifest conversion");
    // Keep the master so embedded audio/subtitle groups remain attached on both players.
    return [{url:manifest.url,label:name+" - Auto",quality:"Auto",headers:headers,subtitles:subtitles}];
}
function chDaily(url,name) {
    var doc=requestText(url), internal=doc.body.slice(doc.body.indexOf('"dmInternalData":')), ts=/"ts"\s*:\s*(\d+)/.exec(internal), visitor=/"v1st"\s*:\s*"([^"]+)"/.exec(internal);
    var query=/[?&]video=([^&]+)/.exec(url), id=query ? decodeURIComponent(query[1]) : url.replace(/[?#].*$/,"").split("/").pop();
    if (!id || !ts || !visitor) throw new Error("Dailymotion public metadata context absent");
    var data=requestJSON("https://www.dailymotion.com/player/metadata/video/"+encodeURIComponent(id)+"?locale=en-US&dmV1st="+encodeURIComponent(visitor[1])+"&dmTs="+ts[1]+"&is_native_app=0");
    if (data.error || !data.qualities || !data.qualities.auto || !data.qualities.auto.length) throw new Error("Dailymotion public stream unavailable; protected/login flows unsupported");
    var tracks=[], subtitles=data.subtitles && data.subtitles.data || {};
    Object.keys(subtitles).forEach(function(key) { var track=subtitles[key]; if (track.urls && track.urls.length) tracks.push({url:track.urls[0],label:track.label,language:key}); });
    var formats=data.stream_formats || {}, fmp4=Object.keys(formats).length>0 && Object.keys(formats).every(function(key) { return String(formats[key]).toLowerCase()==="fmp4"; });
    return chHLS(data.qualities.auto[0].url,{Referer:"https://www.dailymotion.com/",Origin:"https://www.dailymotion.com",Accept:"*/*"},name,tracks,fmp4);
}
function chVatchus(url,name) {
    var doc=requestText(url), script=first(doc.body,"script:containsData(document.write)").html, match=/ = \[([\s\S]*?)\];/.exec(script);
    if (!match) throw new Error("Vatchus public player data absent");
    var values=match[1].replace(/"/g,"").split(",").map(function(value) { return parseInt(miyomi.base64Decode(value.trim()).replace(/\D/g,""),10); });
    if (!values.length || values.some(function(value) { return !isFinite(value); })) throw new Error("Invalid Vatchus player numbers");
    var offset=values[0]-60, decoded=values.map(function(value) { return String.fromCharCode(value-offset); }).join(""), file=/file:'([^']+)'/.exec(decoded), tracks=[];
    if (!file) throw new Error("Vatchus public playlist absent");
    var section=/tracks:\[([\s\S]*?)\]/.exec(decoded);
    if (section) section[1].split("{").slice(1).forEach(function(part) {
        if (part.indexOf('"kind":"captions"')<0) return;
        var track=/file":"([^"]+)"/.exec(part), label=/label":"([^"]+)"/.exec(part);
        if (track) tracks.push({url:track[1],label:label ? label[1] : "Subtitles"});
    });
    return chHLS(file[1],{Referer:url},name,tracks,false);
}
function getStreams(url) {
    if (typeof miyomi.getCapabilities!=="function" || miyomi.getCapabilities().indexOf("externalSubtitles")<0) throw new Error("Update Miyomi: ChineseAnime requires externalSubtitles support");
    var doc=chDoc(url), result=[], failures=[];
    var mirrors=nodes(doc.body,"select.mirror > option[data-index], ul.mirror a[data-em]");
    if (mirrors.length>20) throw new Error("ChineseAnime mirror list exceeds bounded request budget");
    mirrors.forEach(function(row) {
        try {
            var data=row.attrs["data-em"] || row.attrs.value, html=/^https:\/\//.test(data) ? requestText(data).body : miyomi.base64Decode(data);
            var frame=first(html,"iframe[src]").attrs.src || first(html,"meta[itemprop=embedUrl][content]").attrs.content;
            if (!frame) throw new Error("Public embed absent");
            var target=absolute(doc.url,frame), host=/^https:\/\/([^/]+)/.exec(target)[1];
            if (/(^|\.)dailymotion\.com$/.test(host)) result=result.concat(chDaily(target,row.text));
            else if (/(^|\.)vatchus\./.test(host)) result=result.concat(chVatchus(target,row.text));
            else failures.push("Unsupported public host: "+host);
        } catch(e) { failures.push(e.message || String(e)); }
    });
    if (!result.length) throw new Error("No supported public ChineseAnime streams: "+failures.join("; "));
    return result;
}
