/* Johannesburg CBD drive - Babylon.js
   Buildings and roads from OpenStreetMap (ODbL). */
(function () {
  'use strict';
  var S = window.BABYLON, D = window.JHB;
  var canvas = document.getElementById('renderCanvas');
  var lmsg = document.getElementById('lmsg'), bar = document.querySelector('#bar i');
  function progress(p, msg) { bar.style.width = (p * 100).toFixed(0) + '%'; if (msg) lmsg.textContent = msg; }

  var engine = new S.Engine(canvas, true, {
    stencil: true, antialias: true, preserveDrawingBuffer: true,
    powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false
  }, false);
  engine.setHardwareScalingLevel(Math.min(1.5, 1 / (window.devicePixelRatio > 2 ? 1.5 : 1)));
  var scene = new S.Scene(engine);
  scene.clearColor = new S.Color4(0.05, 0.04, 0.06, 1);
  scene.ambientColor = new S.Color3(0.2, 0.18, 0.2);
  scene.fogMode = S.Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0016;
  scene.fogColor = new S.Color3(0.42, 0.26, 0.21);

  /* ---------- real sun position for Johannesburg (NOAA solar position) ---------- */
  var CBD = { lat: -26.2041, lon: 28.0456 };
  function solar(lat, lon, d) {
    var rad = Math.PI / 180;
    var jd = d.getTime() / 86400000 + 2440587.5, T = (jd - 2451545) / 36525;
    var L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
    var M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    var e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    var C = Math.sin(M * rad) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
            Math.sin(2 * M * rad) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * rad) * 0.000289;
    var lam = L0 + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * T) * rad);
    var eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    var eps = eps0 + 0.00256 * Math.cos((125.04 - 1934.136 * T) * rad);
    var decl = Math.asin(Math.sin(eps * rad) * Math.sin(lam * rad));
    var y = Math.pow(Math.tan(eps * rad / 2), 2);
    var eq = 4 * (y * Math.sin(2 * L0 * rad) - 2 * e * Math.sin(M * rad) +
             4 * e * y * Math.sin(M * rad) * Math.cos(2 * L0 * rad) -
             0.5 * y * y * Math.sin(4 * L0 * rad) - 1.25 * e * e * Math.sin(2 * M * rad)) / rad;
    var utcMin = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
    var tst = (utcMin + eq + 4 * lon) % 1440;
    var ha = (tst / 4 - 180) * rad;
    var latR = lat * rad;
    var cosZ = Math.sin(latR) * Math.sin(decl) + Math.cos(latR) * Math.cos(decl) * Math.cos(ha);
    var zen = Math.acos(Math.max(-1, Math.min(1, cosZ)));
    var elev = 90 - zen / rad;
    var az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(latR) - Math.tan(decl) * Math.cos(latR)) / rad + 180;
    return { elev: elev, az: az % 360 };
  }
  // the sun's place at sunset today: the last moment it is ~2 degrees above the horizon
  var sunInfo = (function () {
    var base = new Date();
    var best = null;
    for (var m = 15 * 60; m <= 21 * 60; m += 4) {
      var t = new Date(base.getFullYear(), base.getMonth(), base.getDate(), Math.floor(m / 60), m % 60);
      var p = solar(CBD.lat, CBD.lon, t);
      if (!best || Math.abs(p.elev - 2) < Math.abs(best.elev - 2)) { best = { elev: p.elev, az: p.az, at: t }; }
    }
    return best;
  })();
  var SUN = (function () {
    var az = sunInfo.az * Math.PI / 180, el = Math.max(2, sunInfo.elev) * Math.PI / 180;
    var h = Math.cos(el);
    return new S.Vector3(Math.sin(az) * h, Math.sin(el), -Math.cos(az) * h).normalize();
  })();
  window.__sunInfo = sunInfo;

  /* ---------- sky ---------- */
  S.Effect.ShadersStore['jhbSkyVertexShader'] =
    'precision highp float;attribute vec3 position;uniform mat4 worldViewProjection;varying vec3 vPos;' +
    'void main(){vPos=position;gl_Position=worldViewProjection*vec4(position,1.0);}';
  S.Effect.ShadersStore['jhbSkyFragmentShader'] = [
    'precision highp float;varying vec3 vPos;uniform vec3 sunDir;',
    'void main(){',
    ' vec3 d=normalize(vPos); float h=d.y;',
    ' vec3 zenith=vec3(0.055,0.085,0.20);',
    ' vec3 mid=vec3(0.30,0.21,0.26);',
    ' vec3 horizon=vec3(0.98,0.42,0.16);',
    ' vec3 ground=vec3(0.10,0.08,0.09);',
    ' vec3 col;',
    ' if(h>0.0){',
    '   float t=pow(clamp(h,0.0,1.0),0.55);',
    '   col=mix(horizon,mid,smoothstep(0.0,0.30,t));',
    '   col=mix(col,zenith,smoothstep(0.22,1.0,t));',
    ' } else {',
    '   col=mix(horizon*0.5,ground,smoothstep(0.0,0.30,-h));',
    ' }',
    ' float sd=max(dot(d,normalize(sunDir)),0.0);',
    ' col+=vec3(1.0,0.48,0.18)*pow(sd,6.0)*0.45;',
    ' col+=vec3(1.0,0.72,0.40)*pow(sd,140.0)*1.9;',
    ' col+=vec3(1.0,0.93,0.78)*smoothstep(0.9986,0.9995,sd)*4.0;',
    ' float band=0.5+0.5*sin(h*34.0+0.6);',
    ' col=mix(col,col*vec3(1.06,0.94,0.93),band*0.06*smoothstep(0.0,0.35,h));',
    ' gl_FragColor=vec4(col,1.0);',
    '}'
  ].join('\n');
  var skyMat = new S.ShaderMaterial('skyMat', scene, { vertex: 'jhbSky', fragment: 'jhbSky' },
    { attributes: ['position'], uniforms: ['worldViewProjection', 'sunDir'] });
  skyMat.backFaceCulling = false;
  skyMat.disableDepthWrite = true;
  skyMat.setVector3('sunDir', SUN);
  var sky = S.MeshBuilder.CreateSphere('sky', { diameter: 9000, segments: 24, sideOrientation: S.Mesh.BACKSIDE }, scene);
  sky.material = skyMat;
  sky.infiniteDistance = true;
  sky.isPickable = false;

  /* ---------- lights ---------- */
  var sun = new S.DirectionalLight('sun', new S.Vector3(-SUN.x, -SUN.y, -SUN.z), scene);
  sun.intensity = 2.5;
  sun.diffuse = new S.Color3(1.0, 0.70, 0.46);
  sun.specular = new S.Color3(0.55, 0.38, 0.30);
  sun.position = new S.Vector3(-420, 90, 160);
  var hemi = new S.HemisphericLight('hemi', new S.Vector3(0, 1, 0), scene);
  hemi.intensity = 0.52;
  hemi.diffuse = new S.Color3(0.42, 0.50, 0.72);
  hemi.groundColor = new S.Color3(0.26, 0.18, 0.15);

  var shadows = new S.ShadowGenerator(1024, sun);
  shadows.useBlurExponentialShadowMap = true;
  shadows.blurKernel = 12;
  shadows.darkness = 0.42;
  sun.autoUpdateExtends = false;
  sun.autoCalcShadowZBounds = false;
  sun.shadowMinZ = 1;
  sun.shadowMaxZ = 520;

  /* ---------- procedural textures ---------- */
  function makeCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function rnd(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // facade tile: 9.6 m x 9.6 m, 4 windows across, 3 floors up
  function facadeTextures() {
    var N = 512, cols = 4, rows = 3, cw = N / cols, ch = N / rows, r = rnd(9271);
    var base = makeCanvas(N, N), g = base.getContext('2d');
    g.fillStyle = '#cfc9c0'; g.fillRect(0, 0, N, N);
    // vertical tone variation
    var grd = g.createLinearGradient(0, 0, 0, N);
    grd.addColorStop(0, 'rgba(255,255,255,0.12)'); grd.addColorStop(1, 'rgba(0,0,0,0.20)');
    g.fillStyle = grd; g.fillRect(0, 0, N, N);
    var emis = makeCanvas(N, N), e = emis.getContext('2d');
    e.fillStyle = '#000'; e.fillRect(0, 0, N, N);
    for (var i = 0; i < cols; i++) for (var j = 0; j < rows; j++) {
      // spandrel band between floors
      g.fillStyle = 'rgba(0,0,0,0.10)';
      g.fillRect(0, j * ch + ch * 0.86, N, ch * 0.14);
      var x = i * cw + cw * 0.16, y = j * ch + ch * 0.20, w = cw * 0.68, h = ch * 0.52;
      g.fillStyle = '#1b1f27'; g.fillRect(x, y, w, h);
      // glass reflection
      var gg = g.createLinearGradient(x, y, x + w, y + h);
      gg.addColorStop(0, 'rgba(150,175,200,0.32)');
      gg.addColorStop(0.45, 'rgba(60,75,95,0.10)');
      gg.addColorStop(1, 'rgba(20,24,32,0.30)');
      g.fillStyle = gg; g.fillRect(x, y, w, h);
      // frame
      g.strokeStyle = 'rgba(240,238,232,0.30)'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
      g.fillStyle = 'rgba(240,238,232,0.22)'; g.fillRect(x + w * 0.5 - 1, y, 2, h);
      if (r() < 0.34) {
        var warm = r();
        e.fillStyle = warm < 0.74 ? 'rgba(255,196,120,1)' : 'rgba(205,225,255,0.95)';
        e.fillRect(x, y, w, h);
        if (r() < 0.35) { e.fillStyle = 'rgba(0,0,0,0.45)'; e.fillRect(x, y, w * 0.45, h); }
      }
    }
    var t1 = new S.DynamicTexture('facade', { width: N, height: N }, scene, true);
    t1.getContext().drawImage(base, 0, 0); t1.update(false);
    var t2 = new S.DynamicTexture('facadeLit', { width: N, height: N }, scene, true);
    t2.getContext().drawImage(emis, 0, 0); t2.update(false);
    [t1, t2].forEach(function (t) {
      t.wrapU = S.Texture.WRAP_ADDRESSMODE; t.wrapV = S.Texture.WRAP_ADDRESSMODE;
      t.uScale = 1; t.vScale = 1; t.anisotropicFilteringLevel = 8;
    });
    return [t1, t2];
  }

  // road tile: u across the width, v along 12 m
  function roadTexture(kind) {
    var W = 256, H = 256, c = makeCanvas(W, H), g = c.getContext('2d');
    g.fillStyle = kind === 'walk' ? '#6b6862' : '#26262b'; g.fillRect(0, 0, W, H);
    if (kind !== 'walk') {
      g.fillStyle = '#2e2e34';
      for (var i = 0; i < 260; i++) {
        g.globalAlpha = 0.05 + Math.random() * 0.09;
        g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 26, 1 + Math.random() * 2);
      }
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(196,190,170,0.55)';
      g.fillRect(5, 0, 3, H); g.fillRect(W - 8, 0, 3, H);
      if (kind === 'major') {
        g.fillStyle = 'rgba(240,225,180,0.85)';
        g.fillRect(W / 2 - 2, 0, 4, H * 0.45);
      }
    } else {
      g.strokeStyle = 'rgba(30,30,32,0.35)'; g.lineWidth = 2;
      for (var y = 0; y < H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    }
    var t = new S.DynamicTexture('road', { width: W, height: H }, scene, false);
    t.getContext().drawImage(c, 0, 0); t.update(false);
    t.wrapU = S.Texture.WRAP_ADDRESSMODE; t.wrapV = S.Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 8;
    return t;
  }

  // shopfront band used at street level: 9.6 m tile
  function plinthTexture() {
    var N = 512, c = makeCanvas(N, N), g = c.getContext('2d');
    var e = makeCanvas(N, N), eg = e.getContext('2d');
    g.fillStyle = '#9d968c'; g.fillRect(0, 0, N, N);
    eg.fillStyle = '#000'; eg.fillRect(0, 0, N, N);
    for (var i = 0; i < 4; i++) {
      var x = i * 128 + 14, y = 140, w = 100, h = 300;
      g.fillStyle = '#15181d'; g.fillRect(x, y, w, h);
      var gg = g.createLinearGradient(x, y, x, y + h);
      gg.addColorStop(0, 'rgba(150,175,200,0.35)'); gg.addColorStop(1, 'rgba(30,34,42,0.2)');
      g.fillStyle = gg; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(16,18,22,0.9)'; g.fillRect(x + w * 0.47, y, 6, h);
      // fascia sign band
      g.fillStyle = 'rgba(232,226,214,0.55)'; g.fillRect(x - 10, y - 30, w + 20, 22);
      eg.fillStyle = 'rgba(255,214,160,0.85)'; eg.fillRect(x - 10, y - 30, w + 20, 22);
      // lit interior
      eg.fillStyle = 'rgba(255,196,130,0.5)'; eg.fillRect(x, y + h * 0.45, w, h * 0.55);
    }
    g.fillStyle = 'rgba(0,0,0,0.30)'; g.fillRect(0, 0, N, 44);
    function mk(cv, name) {
      var t = new S.DynamicTexture(name, { width: N, height: N }, scene, true);
      t.getContext().drawImage(cv, 0, 0); t.update(false);
      t.wrapU = S.Texture.WRAP_ADDRESSMODE; t.wrapV = S.Texture.WRAP_ADDRESSMODE;
      t.anisotropicFilteringLevel = 8;
      return t;
    }
    return [mk(c, 'plinth'), mk(e, 'plinthLit')];
  }

  var facade = facadeTextures();
  var wallMat = new S.StandardMaterial('wall', scene);
  wallMat.diffuseTexture = facade[0];
  wallMat.emissiveTexture = facade[1];
  wallMat.emissiveColor = new S.Color3(1.0, 0.82, 0.58);
  wallMat.specularColor = new S.Color3(0.10, 0.10, 0.11);
  wallMat.backFaceCulling = false;

  var plinthTex = plinthTexture();
  var plinthMat = new S.StandardMaterial('plinth', scene);
  plinthMat.diffuseTexture = plinthTex[0];
  plinthMat.emissiveTexture = plinthTex[1];
  plinthMat.emissiveColor = new S.Color3(1.0, 0.82, 0.60);
  plinthMat.specularColor = new S.Color3(0.08, 0.08, 0.09);
  plinthMat.backFaceCulling = false;

  var roofMat = new S.StandardMaterial('roof', scene);
  roofMat.diffuseColor = new S.Color3(0.42, 0.41, 0.40);
  roofMat.specularColor = new S.Color3(0.04, 0.04, 0.05);
  roofMat.backFaceCulling = false;

  var groundMat = new S.StandardMaterial('ground', scene);
  groundMat.diffuseColor = new S.Color3(0.145, 0.138, 0.142);
  groundMat.specularColor = new S.Color3(0.02, 0.02, 0.02);

  var matMajor = new S.StandardMaterial('roadMajor', scene);
  matMajor.diffuseTexture = roadTexture('major');
  matMajor.specularColor = new S.Color3(0.05, 0.05, 0.06);
  matMajor.emissiveColor = new S.Color3(0.02, 0.02, 0.03);

  var matMinor = new S.StandardMaterial('roadMinor', scene);
  matMinor.diffuseTexture = roadTexture('minor');
  matMinor.specularColor = new S.Color3(0.04, 0.04, 0.05);

  var matWalk = new S.StandardMaterial('roadWalk', scene);
  matWalk.diffuseTexture = roadTexture('walk');
  matWalk.specularColor = new S.Color3(0.02, 0.02, 0.02);

  var matArea = new S.StandardMaterial('area', scene);
  matArea.specularColor = new S.Color3(0.01, 0.01, 0.01);
  matArea.diffuseColor = S.Color3.White();

  progress(0.12, 'building the city');

  /* ---------- helpers ---------- */
  function signedArea(p) { var a = 0; for (var i = 0, n = p.length; i < n; i++) { var q = p[i], r = p[(i + 1) % n]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }
  function cross2(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
  function inTri(p, a, b, c) {
    var d1 = cross2(a, b, p), d2 = cross2(b, c, p), d3 = cross2(c, a, p);
    return (d1 >= -1e-9 && d2 >= -1e-9 && d3 >= -1e-9) || (d1 <= 1e-9 && d2 <= 1e-9 && d3 <= 1e-9);
  }
  // ear clipping; input ring as [[x,z],...] returns triangle index triples
  function triangulate(ring) {
    var p = ring, i, n = p.length, idx = [], out = [];
    if (n < 3) return out;
    if (signedArea(p) < 0) { p = p.slice().reverse(); }
    for (i = 0; i < n; i++) idx.push(i);
    var guard = 0;
    while (idx.length > 3 && guard++ < n * n + 20) {
      var clipped = false;
      for (i = 0; i < idx.length; i++) {
        var i0 = idx[(i + idx.length - 1) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
        var a = p[i0], b = p[i1], c = p[i2];
        if (cross2(a, b, c) <= 1e-7) continue;
        var bad = false;
        for (var j = 0; j < idx.length; j++) {
          var k = idx[j];
          if (k === i0 || k === i1 || k === i2) continue;
          if (inTri(p[k], a, b, c)) { bad = true; break; }
        }
        if (bad) continue;
        out.push(i0, i1, i2);
        idx.splice(i, 1);
        clipped = true;
        break;
      }
      if (!clipped) break;
    }
    if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
    return out;
  }

  /* ---------- ground ---------- */
  var ground = S.MeshBuilder.CreateGround('ground', { width: 12000, height: 12000, subdivisions: 1 }, scene);
  ground.material = groundMat;
  ground.receiveShadows = true;
  ground.isPickable = false;

  /* ---------- parks / water / rail ---------- */
  (function buildAreas() {
    var pos = [], nor = [], col = [], ind = [], base = 0;
    var PAL = [[0.085, 0.145, 0.085], [0.10, 0.185, 0.10], [0.045, 0.085, 0.135], [0.115, 0.115, 0.125]];
    function tri(a, b, c, color, y) {
      pos.push(a[0], y, a[1], b[0], y, b[1], c[0], y, c[1]);
      for (var i = 0; i < 3; i++) { nor.push(0, 1, 0); col.push(color[0], color[1], color[2], 1); }
      ind.push(base, base + 1, base + 2); base += 3;
    }
    (D.areas || []).forEach(function (entry) {
      var kind = entry[0], flat = entry[1], color = PAL[kind] || PAL[0];
      if (kind === 3 && flat.length === 4) {
        var x1 = flat[0], z1 = flat[1], x2 = flat[2], z2 = flat[3];
        var dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz) || 1, nx = -dz / L * 1.8, nz = dx / L * 1.8;
        var p1 = [x1 + nx, z1 + nz], p2 = [x2 + nx, z2 + nz], p3 = [x2 - nx, z2 - nz], p4 = [x1 - nx, z1 - nz];
        tri(p1, p2, p3, color, 0.035); tri(p1, p3, p4, color, 0.035);
        return;
      }
      var ring = [];
      for (var i = 0; i < flat.length; i += 2) ring.push([flat[i], flat[i + 1]]);
      var tris = triangulate(ring);
      for (var t = 0; t < tris.length; t += 3) {
        tri(ring[tris[t]], ring[tris[t + 1]], ring[tris[t + 2]], color, kind === 2 ? 0.03 : 0.045);
      }
    });
    var m = new S.Mesh('areas', scene);
    var vd = new S.VertexData();
    vd.positions = pos; vd.normals = nor; vd.colors = col; vd.indices = ind;
    vd.applyToMesh(m);
    m.material = matArea;
    m.isPickable = false;
    m.freezeWorldMatrix();
  })();

  /* ---------- roads ---------- */
  var roadMeshes = {};
  (function buildRoads() {
    var groups = { major: [], minor: [], walk: [] };
    (D.roads || []).forEach(function (r) {
      var ni = r[0], w = r[1], klass = r[2], flat = r[4];
      var key = klass === 0 ? 'major' : (klass === 1 ? 'minor' : 'walk');
      var pts = [];
      for (var i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
      if (pts.length < 2) return;
      var g = groups[key];
      // miter normals
      var nrm = [], total = [0];
      for (i = 0; i < pts.length; i++) {
        var pPrev = pts[Math.max(0, i - 1)], pNext = pts[Math.min(pts.length - 1, i + 1)];
        var dx = pNext[0] - pPrev[0], dz = pNext[1] - pPrev[1], L = Math.hypot(dx, dz) || 1;
        nrm.push([-dz / L, dx / L]);
        if (i > 0) total.push(total[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      }
      var baseIdx = g.length / 3 | 0;
      var y = 0.055 + (Math.random() * 0.006);
      for (i = 0; i < pts.length; i++) {
        var hw = w / 2, n = nrm[i];
        g.push(pts[i][0] + n[0] * hw, y, pts[i][1] + n[1] * hw);
        g.push(pts[i][0] - n[0] * hw, y, pts[i][1] - n[1] * hw);
      }
      g.base = g.base || 0;
    });
    // build meshes per group using accumulated strips
    Object.keys(groups).forEach(function (key) {
      var pos = [], nor = [], uv = [], ind = [], vbase = 0;
      var mat = key === 'major' ? matMajor : (key === 'minor' ? matMinor : matWalk);
      (D.roads || []).forEach(function (r) {
        var klass = r[2], w = r[1], flat = r[4];
        var k2 = klass === 0 ? 'major' : (klass === 1 ? 'minor' : 'walk');
        if (k2 !== key) return;
        var pts = [];
        for (var i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
        if (pts.length < 2) return;
        var nrm = [], cum = [0];
        for (i = 0; i < pts.length; i++) {
          var pPrev = pts[Math.max(0, i - 1)], pNext = pts[Math.min(pts.length - 1, i + 1)];
          var dx = pNext[0] - pPrev[0], dz = pNext[1] - pPrev[1], L = Math.hypot(dx, dz) || 1;
          nrm.push([-dz / L, dx / L]);
          if (i > 0) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        }
        var y = 0.06 + (Math.abs(r[0] * 7 + pts.length) % 9) * 0.0025;
        for (i = 0; i < pts.length; i++) {
          var hw = w / 2, n = nrm[i], v = cum[i] / 12;
          pos.push(pts[i][0] + n[0] * hw, y, pts[i][1] + n[1] * hw);
          pos.push(pts[i][0] - n[0] * hw, y, pts[i][1] - n[1] * hw);
          nor.push(0, 1, 0, 0, 1, 0);
          uv.push(0, v, 1, v);
          if (i > 0) {
            var a = vbase + (i - 1) * 2;
            ind.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          }
        }
        vbase += pts.length * 2;
      });
      if (!pos.length) return;
      var m = new S.Mesh('roads_' + key, scene);
      var vd = new S.VertexData();
      vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.indices = ind;
      vd.applyToMesh(m);
      m.material = mat;
      m.receiveShadows = true;
      m.isPickable = false;
      m.freezeWorldMatrix();
      roadMeshes[key] = m;
    });
  })();

  progress(0.4, 'extruding buildings');

  /* ---------- buildings ---------- */
  var wallPos = [], wallNor = [], wallUv = [], wallCol = [], wallInd = [], wallBase = 0;
  var plPos = [], plNor = [], plUv = [], plCol = [], plInd = [], plBase = 0;
  var roofPos = [], roofNor = [], roofCol = [], roofInd = [], roofBase = 0;
  var grid = new Map(), CELL = 50;
  var FACADE = [
    [0.74, 0.72, 0.68], [0.70, 0.60, 0.50], [0.60, 0.46, 0.39],
    [0.46, 0.52, 0.58], [0.80, 0.78, 0.74], [0.56, 0.55, 0.54]
  ];
  var TILE = 9.6;

  (D.buildings || []).forEach(function (b, bi) {
    var h = b[0], ci = b[1], flat = b[2];
    var ring = [];
    for (var i = 0; i < flat.length; i += 2) ring.push([flat[i], flat[i + 1]]);
    if (ring.length < 3) return;
    if (signedArea(ring) < 0) ring = ring.slice().reverse();
    var col = FACADE[ci % FACADE.length];
    if (h > 55) col = [0.34, 0.40, 0.47];
    var shade = 0.86 + ((bi * 37) % 23) / 100;
    var c0 = col[0] * shade, c1 = col[1] * shade, c2 = col[2] * shade;

    // street-level shopfront band
    var plinthH = h > 8 ? 4.2 : 0;
    var uOff = (bi % 6) / 6;
    var uRun = 0;
    for (i = 0; i < ring.length; i++) {
      var a = ring[i], bb = ring[(i + 1) % ring.length];
      var dx = bb[0] - a[0], dz = bb[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 0.4) continue;
      var nx = dz / len, nz = -dx / len;
      var u0 = uRun / TILE + uOff, u1 = (uRun + len) / TILE + uOff;
      if (plinthH > 0) {
        plPos.push(a[0], 0, a[1], bb[0], 0, bb[1], bb[0], plinthH, bb[1], a[0], plinthH, a[1]);
        plNor.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
        plUv.push(u0, 0, u1, 0, u1, 1, u0, 1);
        var pc = 0.78 + ((bi * 17) % 15) / 100;
        for (var q = 0; q < 4; q++) plCol.push(pc, pc * 0.97, pc * 0.93, 1);
        plInd.push(plBase, plBase + 1, plBase + 2, plBase, plBase + 2, plBase + 3);
        plBase += 4;
      }
      var v1 = (h - plinthH) / TILE;
      wallPos.push(a[0], plinthH, a[1], bb[0], plinthH, bb[1], bb[0], h, bb[1], a[0], h, a[1]);
      wallNor.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
      wallUv.push(u0, 0, u1, 0, u1, v1, u0, v1);
      for (var k = 0; k < 4; k++) wallCol.push(c0, c1, c2, 1);
      wallInd.push(wallBase, wallBase + 1, wallBase + 2, wallBase, wallBase + 2, wallBase + 3);
      wallBase += 4;
      uRun += len;
    }

    // roof
    var tris = triangulate(ring);
    for (i = 0; i < tris.length; i += 3) {
      var p1 = ring[tris[i]], p2 = ring[tris[i + 1]], p3 = ring[tris[i + 2]];
      roofPos.push(p1[0], h, p1[1], p2[0], h, p2[1], p3[0], h, p3[1]);
      roofNor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      var rs = 0.34 + ((bi * 13) % 11) / 100;
      for (k = 0; k < 3; k++) roofCol.push(rs, rs * 0.98, rs * 0.96, 1);
      roofInd.push(roofBase, roofBase + 1, roofBase + 2);
      roofBase += 3;
    }

    // collision aabb into grid
    var minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (i = 0; i < ring.length; i++) {
      if (ring[i][0] < minX) minX = ring[i][0];
      if (ring[i][0] > maxX) maxX = ring[i][0];
      if (ring[i][1] < minZ) minZ = ring[i][1];
      if (ring[i][1] > maxZ) maxZ = ring[i][1];
    }
    var box = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, h: h };
    for (var cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++) {
      for (var cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) {
        var key = cx + ',' + cz;
        var arr = grid.get(key);
        if (!arr) { arr = []; grid.set(key, arr); }
        arr.push(box);
      }
    }
  });

  function makeMesh(name, pos, nor, col, ind, uvs) {
    var m = new S.Mesh(name, scene);
    var vd = new S.VertexData();
    vd.positions = pos; vd.normals = nor; vd.colors = col; vd.indices = ind;
    if (uvs) vd.uvs = uvs;
    vd.applyToMesh(m);
    m.freezeWorldMatrix();
    return m;
  }
  var plinths = makeMesh('plinths', plPos, plNor, plCol, plInd, plUv);
  plinths.material = plinthMat;
  plinths.receiveShadows = true;
  shadows.addShadowCaster(plinths);
  var walls = makeMesh('walls', wallPos, wallNor, wallCol, wallInd, wallUv);
  walls.material = wallMat;
  walls.receiveShadows = true;
  var roofs = makeMesh('roofs', roofPos, roofNor, roofCol, roofInd, null);
  roofs.material = roofMat;
  roofs.receiveShadows = true;
  shadows.addShadowCaster(walls);
  shadows.addShadowCaster(roofs);

  var buildingCount = (D.buildings || []).length;
  progress(0.72, 'starting the engine');

  /* ---------- car ---------- */
  var carRoot = new S.TransformNode('car', scene);
  var bodyMat = new S.StandardMaterial('bodyMat', scene);
  bodyMat.diffuseColor = new S.Color3(0.62, 0.16, 0.12);
  bodyMat.specularColor = new S.Color3(0.85, 0.85, 0.9);
  bodyMat.specularPower = 64;
  var glassMat = new S.StandardMaterial('glassMat', scene);
  glassMat.diffuseColor = new S.Color3(0.06, 0.09, 0.12);
  glassMat.specularColor = new S.Color3(1, 1, 1);
  glassMat.specularPower = 96;
  var tyreMat = new S.StandardMaterial('tyreMat', scene);
  tyreMat.diffuseColor = new S.Color3(0.05, 0.05, 0.055);

  function box(name, w, h, d, x, y, z, mat) {
    var m = S.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z); m.material = mat; m.parent = carRoot;
    m.receiveShadows = true;
    return m;
  }
  box('body', 1.86, 0.56, 4.3, 0, 0.62, 0, bodyMat);
  box('bonnet', 1.78, 0.24, 1.1, 0, 0.98, 1.55, bodyMat);
  box('cabin', 1.62, 0.52, 2.05, 0, 1.12, -0.18, glassMat);
  box('roof', 1.5, 0.10, 1.7, 0, 1.42, -0.25, bodyMat);
  box('tail', 1.7, 0.16, 0.2, 0, 0.92, -2.14, bodyMat);
  for (var wi = 0; wi < 4; wi++) {
    var wx = wi % 2 === 0 ? -0.94 : 0.94, wz = wi < 2 ? 1.4 : -1.42;
    var wheel = S.MeshBuilder.CreateCylinder('wheel' + wi, { diameter: 0.68, height: 0.26, tessellation: 16 }, scene);
    wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, 0.34, wz);
    wheel.material = tyreMat; wheel.parent = carRoot;
  }
  var headMat = new S.StandardMaterial('headMat', scene);
  headMat.emissiveColor = new S.Color3(1, 0.93, 0.78);
  headMat.diffuseColor = new S.Color3(1, 0.95, 0.85);
  [-0.62, 0.62].forEach(function (x, i) {
    var hl = S.MeshBuilder.CreateSphere('hl' + i, { diameter: 0.26, segments: 8 }, scene);
    hl.position.set(x, 0.78, 2.16); hl.material = headMat; hl.parent = carRoot;
  });
  var tailMat = new S.StandardMaterial('tailMat', scene);
  tailMat.emissiveColor = new S.Color3(1, 0.15, 0.1);
  [-0.7, 0.7].forEach(function (x, i) {
    var tl = S.MeshBuilder.CreateBox('tl' + i, { width: 0.36, height: 0.12, depth: 0.06 }, scene);
    tl.position.set(x, 0.95, -2.16); tl.material = tailMat; tl.parent = carRoot;
  });
  var headlight = new S.SpotLight('headlight', new S.Vector3(0, 0.8, 2.2), new S.Vector3(0, -0.12, 1), 1.15, 2.2, scene);
  headlight.diffuse = new S.Color3(1, 0.92, 0.78);
  headlight.intensity = 9;
  headlight.range = 70;

  /* ---------- spawn on a real street ---------- */
  var NAMES = D.names || [];
  function wayName(r) { return r[0] >= 0 ? NAMES[r[0]] : ''; }
  var spawn = { x: 0, z: 0, yaw: 0, name: '' };
  (function pickSpawn() {
    var want = ['Commissioner Street', 'Albertina Sisulu Road', 'Jeppe Street', 'Eloff Street', 'Rissik Street'];
    for (var w = 0; w < want.length; w++) {
      var best = null, bestD = 1e12;
      (D.roads || []).forEach(function (r) {
        if (wayName(r) !== want[w]) return;
        var flat = r[4], n = flat.length / 2;
        if (n < 3) return;
        var mx = flat[Math.floor(n / 2) * 2], mz = flat[Math.floor(n / 2) * 2 + 1];
        var d = Math.hypot(mx, mz);
        if (d < bestD) { bestD = d; best = { r: r, mx: mx, mz: mz, i: Math.floor(n / 2) }; }
      });
      if (best) {
        var flat = best.r[4], i = best.i;
        var x1 = flat[(i - 1) * 2], z1 = flat[(i - 1) * 2 + 1], x2 = flat[(i + 1) * 2], z2 = flat[(i + 1) * 2 + 1];
        spawn.x = best.mx; spawn.z = best.mz;
        spawn.yaw = Math.atan2(x2 - x1, z2 - z1);
        spawn.name = want[w];
        return;
      }
    }
  })();

  var car = { x: spawn.x, z: spawn.z, yaw: spawn.yaw, speed: 0 };
  var SPAWN = { x: spawn.x, z: spawn.z, yaw: spawn.yaw };

  /* ---------- collision ---------- */
  function blocked(x, z, r) {
    var cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) {
      var arr = grid.get((cx + i) + ',' + (cz + j));
      if (!arr) continue;
      for (var k = 0; k < arr.length; k++) {
        var b = arr[k];
        if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return true;
      }
    }
    return false;
  }

  /* ---------- camera ---------- */
  var camera = new S.FreeCamera('cam', new S.Vector3(car.x, 4, car.z - 10), scene);
  camera.minZ = 0.4; camera.maxZ = 8000; camera.fov = 1.05;
  camera.setTarget(new S.Vector3(car.x, 1.4, car.z));
  scene.activeCamera = camera;

  /* ---------- input ---------- */
  var keys = { gas: false, brake: false, left: false, right: false };
  var KEYMAP = {
    KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right'
  };
  window.addEventListener('keydown', function (e) {
    var k = KEYMAP[e.code];
    if (k) { keys[k] = true; e.preventDefault(); }
    if (e.code === 'KeyC') { aerial = !aerial; }
    if (e.code === 'KeyR') { car.x = SPAWN.x; car.z = SPAWN.z; car.yaw = SPAWN.yaw; car.speed = 0; }
  });
  window.addEventListener('keyup', function (e) {
    var k = KEYMAP[e.code];
    if (k) { keys[k] = false; e.preventDefault(); }
  });
  window.addEventListener('blur', function () { keys.gas = keys.brake = keys.left = keys.right = false; });

  var isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  if (isTouch) document.body.classList.add('touch');
  function bindBtn(id, key) {
    var el = document.getElementById(id);
    if (!el) return;
    function on(e) { keys[key] = true; el.classList.add('on'); e.preventDefault(); }
    function off(e) { keys[key] = false; el.classList.remove('on'); if (e) e.preventDefault(); }
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  bindBtn('bGas', 'gas'); bindBtn('bBrake', 'brake'); bindBtn('bLeft', 'left'); bindBtn('bRight', 'right');

  var aerial = false;
  var baseFog = 0.0016;
  var subEl = document.getElementById('sub');
  var SUBTITLE = subEl.textContent;
  fetch('https://api.open-meteo.com/v1/forecast?latitude=-26.2041&longitude=28.0456&current=temperature_2m,cloud_cover,wind_speed_10m&timezone=Africa%2FJohannesburg')
    .then(function (r) { return r.json(); })
    .then(function (j) {
      var c = j && j.current;
      if (!c) return;
      var cc = c.cloud_cover || 0;
      baseFog = 0.0012 + (cc / 100) * 0.0014;
      subEl.textContent = SUBTITLE + ' · ' + Math.round(c.temperature_2m) + '\u00b0C, ' + Math.round(cc) + '% cloud, ' + Math.round(c.wind_speed_10m) + ' km/h wind';
      window.__weather = c;
    })
    .catch(function () { });

  /* ---------- street name under the car ---------- */
  var streetEl = document.getElementById('street');
  var streetName = '', streetTimer = 0;
  function nearestStreet(x, z) {
    var best = '', bestD = 45;
    for (var i = 0; i < D.roads.length; i++) {
      var r = D.roads[i];
      var nm = wayName(r);
      if (!nm) continue;
      var flat = r[4];
      for (var k = 0; k < flat.length - 2; k += 2) {
        var ax = flat[k], az = flat[k + 1], bx = flat[k + 2], bz = flat[k + 3];
        var dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
        var t = L2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
        var px = ax + dx * t, pz = az + dz * t;
        var d = Math.hypot(x - px, z - pz);
        if (d < bestD) { bestD = d; best = nm; }
      }
    }
    return best;
  }

  /* ---------- drive loop ---------- */
  var MAX_SPEED = 24, MAX_REV = 7, ACCEL = 8.5, BRAKE = 15, DRAG = 0.55;
  var speedEl = document.getElementById('speed');
  var fpsEl = document.getElementById('fps');
  var frames = 0, fpsClock = 0, fpsValue = 0, hudClock = 0, frameMs = 0, msAcc = 0, msCount = 0;

  function step(dt) {
    var throttle = (keys.gas ? 1 : 0) - (keys.brake ? 1 : 0);
    if (throttle > 0) car.speed += ACCEL * dt;
    else if (throttle < 0) {
      if (car.speed > 0.4) car.speed -= BRAKE * dt;
      else car.speed -= 4.5 * dt;
    } else {
      car.speed -= car.speed * DRAG * dt;
      if (Math.abs(car.speed) < 0.12) car.speed = 0;
    }
    car.speed = Math.max(-MAX_REV, Math.min(MAX_SPEED, car.speed));

    var steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (steer !== 0 && Math.abs(car.speed) > 0.25) {
      var grip = Math.min(1, Math.abs(car.speed) / 7);
      car.yaw -= steer * 1.45 * grip * dt * (car.speed >= 0 ? 1 : -1);
    }

    var fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    var nx = car.x + fx * car.speed * dt;
    var nz = car.z + fz * car.speed * dt;
    var R = 1.7;
    if (!blocked(nx, nz, R)) { car.x = nx; car.z = nz; }
    else if (!blocked(nx, car.z, R)) { car.x = nx; car.speed *= 0.86; }
    else if (!blocked(car.x, nz, R)) { car.z = nz; car.speed *= 0.86; }
    else { car.speed *= -0.15; }

    var lim = 2600;
    car.x = Math.max(-lim, Math.min(lim, car.x));
    car.z = Math.max(-lim, Math.min(lim, car.z));

    carRoot.position.set(car.x, 0, car.z);
    carRoot.rotation.y = car.yaw;
    headlight.position.set(car.x + fx * 2.1, 0.85, car.z + fz * 2.1);
    headlight.direction = new S.Vector3(fx, -0.13, fz);

    // sun follows the car so the shadow map stays sharp
    sun.position.set(car.x + SUN.x * 320, SUN.y * 320, car.z + SUN.z * 320);

    // camera
    var camTarget = new S.Vector3(car.x, 1.35, car.z);
    if (aerial) {
      scene.fogDensity = 0.00032;
      var want = new S.Vector3(car.x - fx * 430, 560, car.z - fz * 430);
      camera.position = S.Vector3.Lerp(camera.position, want, 1 - Math.exp(-dt * 3.4));
      var far = new S.Vector3(car.x + fx * 700, 30, car.z + fz * 700);
      camera.setTarget(S.Vector3.Lerp(camera.getTarget(), far, 1 - Math.exp(-dt * 3.4)));
    } else {
      scene.fogDensity = baseFog;
      var back = 8.6 + Math.abs(car.speed) * 0.12;
      var want2 = new S.Vector3(car.x - fx * back, 3.5 + Math.abs(car.speed) * 0.03, car.z - fz * back);
      camera.position = S.Vector3.Lerp(camera.position, want2, 1 - Math.exp(-dt * 6));
      var look = new S.Vector3(car.x + fx * 14, 1.9, car.z + fz * 14);
      camera.setTarget(S.Vector3.Lerp(camera.getTarget(), look, 1 - Math.exp(-dt * 7)));
    }

    streetTimer -= dt;
    if (streetTimer <= 0) {
      streetTimer = 0.4;
      streetName = nearestStreet(car.x, car.z);
      streetEl.textContent = streetName || '\u00a0';
    }
  }

  var last = performance.now();
  var qualityParam = (new URLSearchParams(location.search)).get('q') || 'auto';
  var qualityLevel = 'high', adaptAt = 3.0, adaptClock = 0;
  function adapt() {
    if (qualityParam !== 'auto') return;
    if (qualityLevel === 'high' && fpsValue < 26) {
      sun.shadowEnabled = false; qualityLevel = 'no-shadows';
    } else if (qualityLevel === 'no-shadows' && fpsValue < 20) {
      engine.setHardwareScalingLevel(1.6); qualityLevel = 'reduced-res';
    } else if (qualityLevel === 'reduced-res' && fpsValue < 14) {
      engine.setHardwareScalingLevel(2.2); qualityLevel = 'low-res';
    }
  }
  engine.runRenderLoop(function () {
    var now = performance.now();
    var real = (now - last) / 1000;
    var dt = Math.min(0.05, real);
    last = now;
    step(dt);
    var t0 = performance.now();
    scene.render();
    msAcc += performance.now() - t0; msCount++;
    if (msCount >= 20) { frameMs = msAcc / msCount; msAcc = 0; msCount = 0; }
    frames++;
    fpsClock += real; hudClock += real; adaptClock += real;
    if (adaptClock > adaptAt) { adaptClock = 0; adaptAt = 2.5; adapt(); }
    if (fpsClock >= 0.5) { fpsValue = Math.round(frames / fpsClock); frames = 0; fpsClock = 0; }
    if (hudClock >= 0.15) {
      hudClock = 0;
      speedEl.innerHTML = Math.round(Math.abs(car.speed) * 3.6) + '<span>KM/H</span>';
      fpsEl.textContent = fpsValue + ' FPS · ' + buildingCount + ' buildings';
    }
  });

  window.addEventListener('resize', function () { engine.resize(); });
  window.addEventListener('orientationchange', function () { setTimeout(function () { engine.resize(); }, 250); });

  /* ---------- test / inspection api ---------- */
  window.__jhb = {
    ready: true,
    get pos() { return { x: car.x, z: car.z }; },
    get speed() { return car.speed; },
    get fps() { return fpsValue; },
    get quality() { return qualityLevel; },
    get weather() { return window.__weather || null; },
    get sun() { return window.__sunInfo ? { elev: +__sunInfo.elev.toFixed(2), az: +__sunInfo.az.toFixed(2), at: __sunInfo.at.toString() } : null; },
    get frameMs() { return +frameMs.toFixed(2); },
    get tris() { return Math.round(scene.getActiveIndices() / 3); },
    get drawCalls() { return engine._drawCalls ? engine._drawCalls.current : null; },
    get street() { return streetName; },
    get aerial() { return aerial; },
    setAerial: function (v) { aerial = !!v; },
    drive: function (ms, keysOn) {
      var k = keysOn || ['gas'];
      k.forEach(function (n) { keys[n] = true; });
      return new Promise(function (res) {
        setTimeout(function () { k.forEach(function (n) { keys[n] = false; }); res({ x: car.x, z: car.z, speed: car.speed }); }, ms);
      });
    },
    reset: function () { car.x = SPAWN.x; car.z = SPAWN.z; car.yaw = SPAWN.yaw; car.speed = 0; },
    spawn: SPAWN,
    buildings: buildingCount,
    scene: scene, engine: engine, camera: camera
  };

  var loader = document.getElementById('loader');
  progress(1, 'ready');
  scene.executeWhenReady(function () {
    setTimeout(function () {
      loader.style.opacity = '0';
      setTimeout(function () { loader.style.display = 'none'; }, 650);
    }, 220);
  });
})();
