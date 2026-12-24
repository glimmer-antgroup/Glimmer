"use strict";

const icons = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7Z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>',
  expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>',
};
const main = document.querySelector("main");
const theater = document.querySelector("#theater");
const theaterVideo = document.querySelector("#theater-video");
let active = null;
let resumeAfterTheater = false;

function init() {
  const data = JSON.parse(document.querySelector("#comparison-data").textContent);
  const containers = new Map([...main.querySelectorAll(".comparison-group")].map(group => [group.id, group]));
  const productVideos = [];
  const grid = main.querySelector(".product-grid");
  for (const media of data.productVideos) {
    const panel = document.createElement("figure");
    panel.className = `product-panel product-panel--${media.role}`;
    const label = document.createElement("figcaption");
    label.className = "product-label";
    label.textContent = media.name;
    const frame = document.createElement("div");
    frame.className = "product-frame";
    const video = document.createElement("video");
    video.className = "product-video";
    video.controls = true;
    video.playsInline = true;
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.autoplay = true;
    video.preload = "metadata";
    video.poster = media.poster;
    video.src = media.src;
    video.setAttribute("aria-label", media.name);
    frame.append(video);
    panel.append(label, frame);
    grid.append(panel);
    productVideos.push(video);
  }
  const states = data.cases.map(item => {
    const section = document.createElement("section");
    section.className = "comparison";
    section.id = item.id;
    section.dataset.case = item.id;
    if (item.aspectRatio) section.style.setProperty("--video-aspect", item.aspectRatio);
    section.innerHTML = `
      <div class="section-heading"><h4 class="prompt">${item.prompt}</h4><button class="icon-button group-play" aria-label="Play comparison" aria-pressed="false">${icons.play}</button></div>
      <div class="video-grid">${data.methods.map(method => `
        <article class="method-card${method.highlight ? " glimmer" : ""}">
          <div class="method-label"><span>${method.name}</span></div>
          <div class="video-wrap"><video playsinline muted preload="none" tabindex="0" aria-label="${method.name}"></video><button class="icon-button expand" aria-label="Enlarge ${method.name}">${icons.expand}</button></div>
        </article>`).join("")}</div>
      <div class="playback"><input class="seek" type="range" min="0" max="1000" step="1" value="0" aria-label="Seek comparison"></div>`;
    containers.get(item.section).append(section);
    const state = { item, section, videos: [...section.querySelectorAll(".video-wrap video")], button: section.querySelector(".group-play"), seek: section.querySelector(".seek"), loaded: false, playing: false, userPaused: false };
    const master = state.videos[0];
    state.videos.forEach((video, index) => {
      video.muted = true;
      video.defaultMuted = true;
      video.addEventListener("click", () => toggle(state));
      video.addEventListener("keydown", event => {
        if (event.key === " " || event.key === "Enter") { event.preventDefault(); toggle(state); }
      });
      video.addEventListener("loadedmetadata", () => {
        if (index !== 0) seekVideo(video, master.currentTime);
        if (state.playing) video.play().catch(() => {});
      });
      section.querySelectorAll(".expand")[index].addEventListener("click", () => {
        resumeAfterTheater = state.playing;
        pause(state);
        document.querySelector("#theater-name").textContent = data.methods[index].name;
        theaterVideo.src = video.currentSrc || video.src;
        theaterVideo.poster = video.poster;
        theaterVideo.muted = true;
        theater.showModal();
        theaterVideo.currentTime = video.currentTime;
        theaterVideo.play().catch(() => {});
      });
    });
    master.addEventListener("ended", () => { if (state.playing) { seek(state, 0); play(state); } });
    state.button.addEventListener("click", () => toggle(state));
    state.seek.addEventListener("input", () => {
      state.seek.style.setProperty("--progress", state.seek.value / 10 + "%");
      seek(state, state.seek.value / 1000 * (master.duration || 0));
    });
    return state;
  });

  function seekVideo(video, seconds) {
    if (Number.isFinite(video.duration)) video.currentTime = Math.min(seconds, Math.max(0, video.duration - .05));
  }
  function seek(state, seconds) { state.videos.forEach(video => seekVideo(video, seconds)); }
  function load(state) {
    if (state.loaded) return;
    state.loaded = true;
    state.videos.forEach((video, index) => {
      const media = state.item.media[data.methods[index].id];
      video.poster = media.poster;
      video.src = media.src;
      video.preload = "metadata";
      video.load();
    });
  }
  let progressFrame = 0;
  function pause(state) {
    if (state === active) cancelAnimationFrame(progressFrame);
    state.playing = false;
    state.videos.forEach(video => video.pause());
    state.button.innerHTML = icons.play;
    state.button.setAttribute("aria-label", "Play comparison");
    state.button.setAttribute("aria-pressed", "false");
  }
  function play(state) {
    if (active && active !== state) pause(active);
    active = state;
    load(state);
    state.playing = true;
    cancelAnimationFrame(progressFrame);
    progressFrame = requestAnimationFrame(progress);
    state.button.innerHTML = icons.pause;
    state.button.setAttribute("aria-label", "Pause comparison");
    state.button.setAttribute("aria-pressed", "true");
    state.videos.forEach(video => { if (!video.ended) video.play().catch(() => {}); });
  }
  function toggle(state) {
    if (state.playing) { state.userPaused = true; pause(state); }
    else { state.userPaused = false; play(state); }
  }
  const near = new IntersectionObserver(entries => {
    entries.forEach(entry => { if (entry.isIntersecting) { load(states.find(state => state.section === entry.target)); near.unobserve(entry.target); } });
  }, { rootMargin: "180px 0px" });
  const visibility = new Map();
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => visibility.set(entry.target, entry.intersectionRatio));
    const state = states.reduce((best, current) => (visibility.get(current.section) || 0) > (visibility.get(best?.section) || 0) ? current : best, null);
    if (!state || visibility.get(state.section) < .16) { if (active) pause(active); active = null; return; }
    if (active !== state) {
      if (active) pause(active);
      active = state;
      if (!state.userPaused && !theater.open && !document.hidden) play(state);
    }
  }, { threshold: [0, .16, .3, .5, .7, .9, 1] });
  states.forEach(state => { near.observe(state.section); observer.observe(state.section); });
  const visibleProducts = new Set();
  const productObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const video = entry.target;
      if (entry.isIntersecting && entry.intersectionRatio >= .15) {
        visibleProducts.add(video);
        if (!document.hidden) video.play().catch(() => {});
      } else {
        visibleProducts.delete(video);
        video.pause();
      }
    }
  }, { threshold: [0, .15] });
  productVideos.forEach(video => productObserver.observe(video));
  if (location.hash) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) requestAnimationFrame(() => target.scrollIntoView({ behavior: "instant" }));
  }
  setInterval(() => {
    if (!active?.playing) return;
    const master = active.videos[0];
    active.videos.slice(1).forEach(video => {
      if (Number.isFinite(video.duration) && Math.abs(video.currentTime - Math.min(master.currentTime, video.duration - .05)) > .3) seekVideo(video, master.currentTime);
    });
  }, 500);
  function progress() {
    if (!active?.playing) return;
    if (Number.isFinite(active.videos[0].duration)) {
      const ratio = active.videos[0].currentTime / active.videos[0].duration;
      active.seek.value = ratio * 1000;
      active.seek.style.setProperty("--progress", `${ratio * 100}%`);
    }
    progressFrame = requestAnimationFrame(progress);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (active) pause(active);
      productVideos.forEach(video => video.pause());
    } else {
      visibleProducts.forEach(video => video.play().catch(() => {}));
      if (active && !active.userPaused && !theater.open) play(active);
    }
  });
  theater.addEventListener("close", () => {
    // A queued close event can arrive after another video has already opened.
    if (theater.open) return;
    theaterVideo.pause();
    theaterVideo.removeAttribute("src");
    theaterVideo.load();
    if (active && resumeAfterTheater && !document.hidden) play(active);
  });
}

document.querySelector("#close-theater").addEventListener("click", () => theater.close());
theater.addEventListener("click", event => { if (event.target === theater) theater.close(); });
try { init(); } catch (error) { console.error(error); main.querySelector(".product-grid").textContent = "The comparisons could not be loaded. Please reload the page."; }
