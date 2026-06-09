const cityInfoCards = {
  "İstanbul": {
    title: "İstanbul",
    subtitle: "Marmara Geçiş İklimi",
    region: "İstanbul Marmara Bölgesi’nde yer alır.",
    features: [
      "Marmara Geçiş İklimi kuşağındadır.",
      "Yazlar genellikle sıcak, kışlar serin ve yağışlı geçer.",
      "Karadeniz ve Akdeniz iklimleri arasında geçiş özellikleri gösterir.",
      "Yıllık sıcaklık farkı iç bölgelere göre daha düşüktür.",
      "Yağış yıl içine dağılmıştır."
    ]
  }
};

const svg = document.getElementById("turkeySvg");
const mapGroup = document.getElementById("mapGroup");
const provinceLayer = document.getElementById("provinceLayer");
const selectedCityLayer = document.getElementById("selectedCityLayer");
const turkeyClimateClip = document.getElementById("turkeyClimateClip");
const cityInfoCard = document.getElementById("cityInfoCard");
const cityInfoTitle = document.getElementById("cityInfoTitle");
const cityInfoSubtitle = document.getElementById("cityInfoSubtitle");
const cityInfoFeatures = document.getElementById("cityInfoFeatures");

let mapState = {
  scale: 1.16,
  tx: 0,
  ty: 10
};

let selectedProvince = null;
let geoBounds = null;

let pointerState = {
  isDragging: false,
  lastX: 0,
  lastY: 0,
  touches: new Map(),
  lastTouchDistance: null,
  lastTouchCenter: null
};

function showCityInfoCard(cityName) {
  const info = cityInfoCards[cityName] || {
    title: cityName,
    subtitle: "İklim bilgisi eklenecek",
    region: `${cityName} için bölge ve konum bilgisi sonraki veri girişinde doldurulacak.`,
    features: [
      "Bu il için iklim özellikleri veri tabanına eklendikçe burada görünecek.",
      "Harita tıklaması ve şehir seçimi aktif çalışıyor.",
      "Şehir bilgi kartı sabit kalır; boş alana tıklayınca kapanmaz."
    ]
  };
  if (!cityInfoCard) return;

  cityInfoTitle.textContent = info.title;
  cityInfoSubtitle.textContent = info.subtitle;
  cityInfoFeatures.innerHTML = "";

  info.features.forEach(item => {
    const li = document.createElement("li");
    li.textContent = item;
    cityInfoFeatures.appendChild(li);
  });

  cityInfoCard.classList.add("active");
}


function provinceName(feature) {
  const p = feature.properties || {};
  return p.name || p.NAME_1 || p.Name || p.il_adi || p.province || p.city || "İl";
}

function flattenCoordinates(geometry) {
  const coords = [];
  const walk = (arr) => {
    if (!Array.isArray(arr)) return;
    if (typeof arr[0] === "number" && typeof arr[1] === "number") {
      coords.push(arr);
    } else {
      arr.forEach(walk);
    }
  };
  walk(geometry.coordinates);
  return coords;
}

function calculateBounds(features) {
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;

  features.forEach(feature => {
    flattenCoordinates(feature.geometry).forEach(([lon, lat]) => {
      minLon = Math.min(minLon, lon);
      maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    });
  });

  return { minLon, maxLon, minLat, maxLat };
}

function project(lon, lat) {
  const w = 1000;
  const h = 560;
  const padX = 78;
  const padY = 84;
  const usableW = w - padX * 2;
  const usableH = h - padY * 2;

  const x = padX + ((lon - geoBounds.minLon) / (geoBounds.maxLon - geoBounds.minLon)) * usableW;
  const y = padY + ((geoBounds.maxLat - lat) / (geoBounds.maxLat - geoBounds.minLat)) * usableH;
  return [x, y];
}

function ringPath(ring) {
  return ring.map(([lon, lat], index) => {
    const [x, y] = project(lon, lat);
    return `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(" ") + " Z";
}

function geometryPath(geometry) {
  if (geometry.type === "Polygon") {
    return geometry.coordinates.map(ringPath).join(" ");
  }

  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.flatMap(poly => poly.map(ringPath)).join(" ");
  }

  return "";
}

function centroidOfFeature(feature) {
  const coords = flattenCoordinates(feature.geometry);
  let sx = 0, sy = 0;

  coords.forEach(([lon, lat]) => {
    const [x, y] = project(lon, lat);
    sx += x;
    sy += y;
  });

  return [sx / coords.length, sy / coords.length];
}

function applyTransform() {
  clampMapState();
  mapGroup.setAttribute(
    "transform",
    `translate(${mapState.tx.toFixed(2)} ${mapState.ty.toFixed(2)}) scale(${mapState.scale.toFixed(3)})`
  );
}

function clampScale(value) {
  return Math.min(3.15, Math.max(0.78, value));
}

function clampMapState() {
  // 11.8: Harita merkez ayarı korunur; doğuya yaklaşmak için sola kaydırma payı artırıldı.
  const maxRight = 85;
  const maxLeft = 175;
  const maxY = 55;
  mapState.tx = Math.min(maxRight, Math.max(-maxLeft, mapState.tx));
  mapState.ty = Math.min(10 + maxY, Math.max(10 - maxY, mapState.ty));
}

function clearSelectedCityLabel() {
  selectedCityLayer.innerHTML = "";
}

function showClickedCityName(cityName, x, y) {
  clearSelectedCityLabel();

  const width = Math.max(82, cityName.length * 12 + 24);
  const height = 30;

  const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
  g.setAttribute("transform", `translate(${x} ${y - 22})`);

  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  rect.setAttribute("x", -width / 2);
  rect.setAttribute("y", -height / 2);
  rect.setAttribute("rx", 15);
  rect.setAttribute("ry", 15);
  rect.setAttribute("width", width);
  rect.setAttribute("height", height);
  rect.setAttribute("class", "clicked-city-label-bg");

  const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
  text.setAttribute("x", 0);
  text.setAttribute("y", 1);
  text.setAttribute("class", "clicked-city-label-text");
  text.textContent = cityName;

  g.appendChild(rect);
  g.appendChild(text);
  selectedCityLayer.appendChild(g);
}

function selectProvince(path, feature) {
  if (selectedProvince) {
    selectedProvince.classList.remove("selected");
  }

  selectedProvince = path;
  selectedProvince.classList.add("selected");

  const name = provinceName(feature);
  const [x, y] = centroidOfFeature(feature);
  showClickedCityName(name, x, y);
  showCityInfoCard(name);
}

function renderTurkey(features) {
  provinceLayer.innerHTML = "";
  if (turkeyClimateClip) turkeyClimateClip.innerHTML = "";
  geoBounds = calculateBounds(features);

  features.forEach(feature => {
    const d = geometryPath(feature.geometry);

    if (turkeyClimateClip) {
      const clipPart = document.createElementNS("http://www.w3.org/2000/svg", "path");
      clipPart.setAttribute("d", d);
      turkeyClimateClip.appendChild(clipPart);
    }

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);

    const name = provinceName(feature);
    path.setAttribute("class", "province");
    path.dataset.name = name;

    path.addEventListener("click", (event) => {
      event.stopPropagation();
      selectProvince(path, feature);
    });

    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = name;
    path.appendChild(title);

    provinceLayer.appendChild(path);
  });

  applyTransform();

  const istanbulPath = [...provinceLayer.querySelectorAll(".province")].find(path => path.dataset.name === "İstanbul");
  const istanbulFeature = features.find(feature => provinceName(feature) === "İstanbul");
  if (istanbulPath && istanbulFeature && !selectedProvince) {
    selectProvince(istanbulPath, istanbulFeature);
  } else {
    showCityInfoCard("İstanbul");
  }
}

svg.addEventListener("click", (event) => {
  // 11.8: Boş harita alanına tıklayınca şehir kartı ve seçili il kapanmaz.
  if (event.target.classList && event.target.classList.contains("province")) return;
});


document.addEventListener("click", (event) => {
  // 11.8: Kart sabit olduğu için genel sayfa tıklamaları kartı kapatmaz.
});

function initTurkeyMap() {
  fetch("https://cdn.jsdelivr.net/gh/alpers/Turkey-Maps-GeoJSON@master/tr-cities.json")
    .then(response => {
      if (!response.ok) throw new Error("Harita verisi alınamadı.");
      return response.json();
    })
    .then(data => renderTurkey(data.features))
    .catch(() => {
      const hint = document.querySelector(".hint");
      if (hint) hint.textContent = "Türkiye il haritası yüklenemedi. İnternet bağlantısı veya GeoJSON kaynağı engellenmiş olabilir.";
    });
}

function getSvgPoint(clientX, clientY) {
  const rect = svg.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * 1000,
    y: ((clientY - rect.top) / rect.height) * 560
  };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function center(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

svg.addEventListener("pointerdown", (event) => {
  svg.setPointerCapture(event.pointerId);
  const p = getSvgPoint(event.clientX, event.clientY);
  pointerState.touches.set(event.pointerId, p);

  if (pointerState.touches.size === 1) {
    pointerState.isDragging = true;
    pointerState.lastX = p.x;
    pointerState.lastY = p.y;
  }

  if (pointerState.touches.size === 2) {
    const pts = [...pointerState.touches.values()];
    pointerState.lastTouchDistance = distance(pts[0], pts[1]);
    pointerState.lastTouchCenter = center(pts[0], pts[1]);
  }
});

svg.addEventListener("pointermove", (event) => {
  if (!pointerState.touches.has(event.pointerId)) return;

  const p = getSvgPoint(event.clientX, event.clientY);
  pointerState.touches.set(event.pointerId, p);

  if (pointerState.touches.size === 1 && pointerState.isDragging) {
    mapState.tx += p.x - pointerState.lastX;
    mapState.ty += p.y - pointerState.lastY;
    pointerState.lastX = p.x;
    pointerState.lastY = p.y;
    applyTransform();
  }

  if (pointerState.touches.size === 2) {
    const pts = [...pointerState.touches.values()];
    const newDistance = distance(pts[0], pts[1]);
    const newCenter = center(pts[0], pts[1]);

    if (pointerState.lastTouchDistance) {
      const scaleRatio = newDistance / pointerState.lastTouchDistance;
      mapState.scale = clampScale(mapState.scale * scaleRatio);

      if (pointerState.lastTouchCenter) {
        mapState.tx += newCenter.x - pointerState.lastTouchCenter.x;
        mapState.ty += newCenter.y - pointerState.lastTouchCenter.y;
      }

      applyTransform();
    }

    pointerState.lastTouchDistance = newDistance;
    pointerState.lastTouchCenter = newCenter;
  }
});

function pointerEnd(event) {
  pointerState.touches.delete(event.pointerId);
  pointerState.isDragging = false;

  if (pointerState.touches.size === 1) {
    const p = [...pointerState.touches.values()][0];
    pointerState.isDragging = true;
    pointerState.lastX = p.x;
    pointerState.lastY = p.y;
  }

  if (pointerState.touches.size < 2) {
    pointerState.lastTouchDistance = null;
    pointerState.lastTouchCenter = null;
  }
}

svg.addEventListener("pointerup", pointerEnd);
svg.addEventListener("pointercancel", pointerEnd);

svg.addEventListener("wheel", (event) => {
  event.preventDefault();
  const delta = event.deltaY > 0 ? -0.08 : 0.08;
  mapState.scale = clampScale(mapState.scale + delta);
  applyTransform();
}, { passive: false });

document.getElementById("zoomInBtn").addEventListener("click", () => {
  mapState.scale = clampScale(mapState.scale + 0.14);
  applyTransform();
});

document.getElementById("zoomOutBtn").addEventListener("click", () => {
  mapState.scale = clampScale(mapState.scale - 0.14);
  applyTransform();
});

document.getElementById("resetMapBtn").addEventListener("click", () => {
  mapState = {
    scale: 1.16,
    tx: 0,
    ty: 10
  };
  applyTransform();
});

document.querySelectorAll(".nav[data-topic]").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav").forEach(b => b.classList.remove("active"));
    button.classList.add("active");
    document.getElementById("topicSelect").value = button.dataset.topic;
  });
});

document.getElementById("topicSelect").addEventListener("change", (event) => {
  const topic = event.target.value;
  document.querySelectorAll(".nav").forEach(b => {
    b.classList.toggle("active", b.dataset.topic === topic);
  });
});

document.getElementById("quizBtn").addEventListener("click", () => {
  alert("Soru aklımızda duruyor ortak. Bunu sonra ekleyeceğiz.");
});

document.querySelectorAll(".bottomCards button").forEach(button => {
  button.addEventListener("click", () => {
    alert("Bu alt başlığı sonraki adımda temiz harita üzerinde konu katmanı olarak açacağız.");
  });
});

initTurkeyMap();


document.body.classList.add("topic-iklim");
