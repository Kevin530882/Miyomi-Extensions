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
/* SPDX-License-Identifier: Apache-2.0; Miyomi contributors, 2026.
 * Reads master-playlist metadata only. Never downloads media segments.
 */
function hlsStreams(url, headers, prefix) {
    var doc = requestText(url,headers), lines = doc.body.split(/\r?\n/), result = [];
    if (lines[0].trim() !== "#EXTM3U") throw new Error("Invalid HLS manifest");
    lines.forEach(function(line,i) {
        if (line.indexOf("#EXT-X-STREAM-INF:") !== 0) return;
        var resolution = /RESOLUTION=\d+x(\d+)/.exec(line), label = resolution ? resolution[1] + "p" : "Auto";
        var j = i + 1;
        while (j < lines.length && (!lines[j].trim() || lines[j].charAt(0) === "#")) j++;
        if (j >= lines.length) throw new Error("HLS variant URI missing");
        result.push({url:absolute(doc.url,lines[j].trim()),quality:label,label:prefix + " - " + label,headers:headers});
    });
    return result.length ? result : [{url:doc.url,quality:"Auto",label:prefix + " - Auto",headers:headers}];
}


var CONFIG = {"baseUrl":"https://www.pornhub.com","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned SalmanBappi Pornhub.kt and PornhubDto.kt.
 * Modified: synchronous SDK v1 direct media/JSON/HLS paths; remote player code is never evaluated.
 */
var phCardSelector="li.pcVideoListItem, li[data-video-id][data-video-vkey], li.videoBox, li.js-popvideoblock, ul#videoSearchResult li, #searchVideos li";
function phDocument(url,listing) {
    var target=absolute(CONFIG.baseUrl+"/",url), response=miyomi.request(target,"GET",{Referer:CONFIG.baseUrl+"/"},null);
    if(!response.ok && !(listing && response.status===404)) throw new Error(response.error || "HTTP "+response.status);
    return {body:response.body,url:response.finalUrl || target};
}
function phIdentity(url) { return url.replace(/^https:\/\/[^/]+/,""); }
function phThumbnail(row,base) {
    var path=(row.attrs["data-path"] || "").replace(/\{index\}/g,"0");
    if(path) {
        var value=path.indexOf("/")===0 && path.indexOf("//")!==0 ? "https://ei.phncdn.com"+path : path.indexOf("//")===0 ? "https:"+path : path;
        var match=/^https:\/\/ei\.phncdn\.com([^?#]*)/.exec(value);
        if(match) { var stable=match[1].split("/plain/")[0]; if(/\.(?:jpe?g|png|webp)$/i.test(stable)) return "https://ei.phncdn.com"+stable; }
    }
    var image=row.attrs["data-image"] || row.attrs["data-mediumthumb"] || row.attrs["data-thumb_url"] || row.attrs["data-src"] || row.attrs.src;
    return image && image.indexOf("data:")!==0 && image.indexOf("blank.gif")<0 ? absolute(base,image) : undefined;
}
function phCatalog(query,page,kind) {
    var path;
    if(query.trim()) {
        var profile=/^(user|model|pornstar|channel):(.+)$/i.exec(query.trim());
        if(profile) {
            var name=encodeURIComponent(profile[2].trim().toLowerCase().replace(/ /g,"-")), type=profile[1].toLowerCase();
            path="/"+(type==="channel" ? "channels" : type==="user" ? "users" : type)+"/"+name+"/videos?page="+page;
        } else path="/video/search?search="+encodeURIComponent(query.trim().replace(/[/?#]/g," ").replace(/\s+/g," ").trim())+"&page="+page;
    } else path=kind==="popular" && page===1 ? "/" : "/video?o="+(kind==="latest" ? "mr" : "ht")+"&page="+page;
    var doc=phDocument(path,true);
    if(nodes(doc.body,"div.noResults, h1.searchPageTitle:matches((?i)no results)").length || /no results found|page not found/i.test(first(doc.body,"title").text)) return {items:[],hasNextPage:false};
    var rows=[];
    if(kind==="popular" && !query) rows=nodes(doc.body,"div#recommendedVideosBox li.pcVideoListItem, ul#recommendedVideos li, div.recommendedVideos li, section.recommendedVideos li, div.videoSectionWrapper:has(h2:matches((?i)recommended)) ul.videos li, #frontPage ul.videos li");
    if(!rows.length) {
        var selector=phCardSelector;
        if(kind==="latest") selector=selector.split(", ").map(function(part) { return part+":not(div#recommendedVideosBox li):not(div.recommendedVideos li):not(section.recommendedVideos li):not(div.featured-video li):not(div.videoSectionWrapper:has(h2:matches((?i)recommended)) li)"; }).join(", ");
        rows=nodes(doc.body,selector);
    }
    var items=[],seen={};
    rows.forEach(function(row) {
        var link=first(row.html,"a[href*=/view_video.php], a[href*='viewkey=']");
        if(!link.attrs.href) return;
        var title=first(row.html,".vidTitleWrapper a[href*=/view_video.php], .vidTitleWrapper a[href*='viewkey='], span.title a, a.thumbnailTitle"), image=first(row.html,"img");
        var name=title.attrs.title || title.text || first(row.html,"a[href*='viewkey='][title]").attrs.title || image.attrs.alt || image.attrs.title || link.attrs.title || link.text;
        var url=phIdentity(absolute(doc.url,link.attrs.href));
        if(!name || seen[url]) return;
        seen[url]=true;
        items.push({url:url,title:name.trim(),coverUrl:phThumbnail(image,doc.url)});
    });
    return {items:items,hasNextPage:nodes(doc.body,"div.page_next a[href], li.page_next a[href], a.page_next[href], a.next[href], ul.pagination li.next a, a[rel=next], .paginationWrapper .next a").length>0};
}
function getPopular(page) { return phCatalog("",page,"popular"); }
function getLatest(page) { return phCatalog("",page,"latest"); }
function search(query,page) { return phCatalog(query,page,"search"); }
function phFlashvars(html) {
    var scripts=nodes(html,"script");
    for(var n=0;n<scripts.length;n++) {
        var match=/var\s+flashvars_\d+\s*=\s*(\{[\s\S]*?\});/.exec(scripts[n].html);
        if(match) try { return JSON.parse(match[1]); } catch(e) {}
    }
    return {};
}
function getDetails(url) {
    var doc=phDocument(url), data=phFlashvars(doc.body), title=first(doc.body,"h1.title span.inlineFree, h1.title, .video-wrapper h1").text || data.video_title || first(doc.body,"meta[property=og:title]").attrs.content;
    if(!title) throw new Error("Video title absent; region/session/site review required");
    var authorMatch=/"author"\s*:\s*"([^"]+)"/.exec(first(doc.body,"script[type=application/ld+json]").html);
    var author=authorMatch ? authorMatch[1] : first(doc.body,"div.userInfo a.usernameWrap, a.bolded[href*=/users/], a.bolded[href*=/model/]").text;
    var genres=nodes(doc.body,"div.categoriesWrapper a[href*='/video?c='], div.tagsWrapper a.item").map(function(row) { return row.text.trim(); }).filter(function(name) { return !!name; });
    if(!genres.length) { var match=/['"]categories_in_video['"]\s*:\s*['"]([^'"]+)['"]/.exec(doc.body); if(match) genres=match[1].split(",").map(function(name) { return name.trim(); }); }
    var views=first(doc.body,"div.ratingInfo div.views span.count, span.views .count").text, rating=first(doc.body,"span.percent").text;
    return {url:phIdentity(doc.url),title:title,coverUrl:first(doc.body,"meta[name=twitter:image]").attrs.content || first(doc.body,"meta[property=og:image]").attrs.content || data.image_url,
        author:author,artist:author,genres:genres,summary:(author ? "Uploader: "+author+"\n" : "")+(views ? "Views: "+views+"\n" : "")+(rating ? "Rating: "+rating+"\n" : ""),status:"completed"};
}
function getEpisodes(url) { var doc=phDocument(url); return [{url:phIdentity(doc.url),name:"Play Video",number:1}]; }
function phResolution(data,url) {
    var values=Array.isArray(data.quality) ? data.quality : [data.quality];
    for(var n=0;n<values.length;n++) { var value=Number(String(values[n] || "").replace(/\D/g,"")); if(value>0) return value; }
    if(data.height) return data.height;
    var match=/(?:^|[^0-9])(2160|1440|1080|720|480|360|240)[pP]?/.exec(url);
    return match ? Number(match[1]) : 0;
}
function getStreams(url) {
    var doc=phDocument(url), data=phFlashvars(doc.body), defs=data.mediaDefinitions || [], mp4=[], hls=[], headers={Referer:CONFIG.baseUrl+"/"};
    function addMP4(def) {
        var value=def.videoUrl;
        if(!value || !/\.mp4(?:\?|$)/i.test(value)) return;
        value=absolute(doc.url,value.replace(/&amp;/g,"&"));
        var resolution=phResolution(def,value);
        mp4.push({url:value,label:resolution ? resolution+"p (MP4)" : "Direct MP4",headers:headers});
    }
    nodes(doc.body,"meta[property=og:video], meta[property=og:video:url], meta[property=og:video:secure_url], meta[name=twitter:player:stream], video source[src*=.mp4], video[src*=.mp4]").forEach(function(row) { addMP4({videoUrl:row.attrs.content || row.attrs.src}); });
    var endpoint=defs.filter(function(def) { return String(def.format).toLowerCase()==="mp4" && (def.videoUrl || "").indexOf("/video/get_media")>=0; })[0];
    if(endpoint) {
        var response=miyomi.request(absolute(doc.url,endpoint.videoUrl),"GET",headers,null);
        if(response.ok) JSON.parse(response.body).forEach(addMP4);
    }
    var format=miyomi.getPref("preferred_stream_format") || "mp4_only";
    if(format!=="mp4_only" || !mp4.length) defs.forEach(function(def) {
        if(!def.videoUrl || !(String(def.format).toLowerCase()==="hls" || /\.m3u8/i.test(def.videoUrl))) return;
        var value=absolute(doc.url,def.videoUrl), resolution=phResolution(def,value);
        try { hls=hls.concat(hlsStreams(value,headers,"HLS")); } catch(e) {}
        hls.push({url:value,label:resolution ? resolution+"p (HLS)" : "HLS",headers:headers});
    });
    var result=format==="hls_only" ? hls : format==="mp4_only" ? mp4.length ? mp4 : hls : mp4.concat(hls), seen={};
    result=result.filter(function(row) { if(seen[row.url]) return false; seen[row.url]=true; return true; });
    result.sort(function(a,b) { return (/MP4/.test(b.label) ? 1 : 0)-(/MP4/.test(a.label) ? 1 : 0) || phResolution({},b.label)-phResolution({},a.label); });
    if(!result.length) throw new Error("No supported direct media; region/session/site review required");
    return result;
}
