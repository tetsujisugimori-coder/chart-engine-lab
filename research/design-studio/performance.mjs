import { addSvg, download } from "./chart.mjs";

const width = 640;
const height = 260;
const byId = (id) => document.getElementById(id);
const host = byId("bench-host");
const start = byId("measure");
const records = [];

function coordinates(count) {
  const points = new Float32Array(count * 2);
  for (let index = 0; index < count; index++) {
    const time = index / (count - 1);
    points[index * 2] = 8 + time * (width - 16);
    points[index * 2 + 1] = height / 2 + 56 * Math.sin(time * 31) + 19 * Math.sin(time * 105);
  }
  return points;
}
function svgRenderer() {
  const node = document.createElementNS("http://www.w3.org/2000/svg","svg");
  node.setAttribute("width",width);
  node.setAttribute("height",height);
  node.setAttribute("viewBox",`0 0 ${width} ${height}`);
  const line = addSvg(node,"polyline",{fill:"none",stroke:"#206651","stroke-width":1});
  return { node, draw(points) {
    const vertices = [];
    for (let index = 0; index < points.length; index += 2) vertices.push(`${points[index]},${points[index+1]}`);
    line.setAttribute("points",vertices.join(" "));
  }, output:() => new Blob([new XMLSerializer().serializeToString(node)]), cleanup() {} };
}
function rasterRenderer(backend) {
  const node = Object.assign(document.createElement("canvas"),{width,height});
  const output = () => new Promise((resolve,reject) => node.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNGに変換できません。"))));
  if (backend === "canvas") {
    const ctx = node.getContext("2d");
    return { node, output, draw(points) {
      ctx.clearRect(0,0,width,height);
      ctx.strokeStyle = "#206651";
      ctx.beginPath();
      ctx.moveTo(points[0],points[1]);
      for (let index = 2; index < points.length; index += 2) ctx.lineTo(points[index],points[index+1]);
      ctx.stroke();
    }, cleanup() {} };
  }
  const gl = node.getContext("webgl",{ antialias:false,preserveDrawingBuffer:true });
  if (!gl) throw new Error("この環境でWebGLコンテキストを作成できません。");
  const program = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER,"attribute vec2 pos; void main(){ gl_Position=vec4(pos.x/320.0-1.0,1.0-pos.y/130.0,0.0,1.0); }"],
    [gl.FRAGMENT_SHADER,"precision mediump float; void main(){ gl_FragColor=vec4(0.125,0.4,0.318,1.0); }"]
  ].map(([type,source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    return shader;
  });
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const buffer = gl.createBuffer();
  const position = gl.getAttribLocation(program,"pos");
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
  return { node, output, draw(points) {
    if (gl.isContextLost()) throw new Error("WebGLコンテキストが失われました。");
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bufferData(gl.ARRAY_BUFFER,points,gl.STREAM_DRAW);
    gl.drawArrays(gl.LINE_STRIP,0,points.length/2);
    gl.flush();
  }, cleanup() {
    gl.deleteBuffer(buffer);
    for (const shader of shaders) gl.deleteShader(shader);
    gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } };
}

const measure = async (backend, count) => {
  if (![100,1000,10000,100000].includes(count)) throw new Error("点数が範囲外です。");
  const points = coordinates(count);
  const samples = [];
  const median = (key) => samples.map((row) => row[key]).sort((a,b) => a-b)[3];
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
  for (let attempt = 0; attempt < 7; attempt++) {
    await frame();
    let renderer;
    try {
      const before = performance.now();
      renderer = backend === "svg" ? svgRenderer() : rasterRenderer(backend);
      host.replaceChildren(renderer.node);
      renderer.draw(points);
      renderer.node.getBoundingClientRect();
      const initial = performance.now() - before;
      const changed = performance.now();
      points[points.length-1] += attempt % 2 ? -8 : 8;
      renderer.draw(points);
      renderer.node.getBoundingClientRect();
      const update = performance.now() - changed;
      const dom = host.querySelectorAll("*").length;
      const rendered = performance.now();
      await frame();
      await frame();
      const frames = performance.now() - rendered;
      const exportStart = performance.now();
      const bytes = (await renderer.output()).size;
      samples.push({initial,update,frames,exportMs:performance.now()-exportStart,dom,bytes});
      if (attempt === 6 && backend !== "svg") {
        const snapshot = await renderer.output();
        const href = URL.createObjectURL(snapshot);
        const image = Object.assign(document.createElement("img"),{src:href,alt:"測定用の折れ線"});
        image.onload = image.onerror = () => URL.revokeObjectURL(href);
        host.replaceChildren(image);
      }
    } finally { renderer?.cleanup(); }
  }
  return {backend,count,status:"PASS",samples,summary:{
    initialMs:median("initial"),updateMs:median("update"),twoFramesMs:median("frames"),dom:median("dom"),exportMs:median("exportMs"),
    outputBytes:median("bytes")
  }};
};

start.onclick = async () => {
  const count = Number(byId("count").value);
  const backend = byId("backend").value;
  const status = byId("status");
  start.disabled = true;
  status.textContent = "測定中です。このタブを表示したままお待ちください。";
  let result;
  try { result = await measure(backend,count); }
  catch (error) { result = { backend,count,status:"BLOCKED",message:error.message }; }
  records.push({ ...result, recordedAt:new Date().toISOString() });
  const row = byId("measurements").insertRow();
  const label = `${backend} · ${count.toLocaleString("ja-JP")}`;
  const format = (value) => `${value.toFixed(2)} ms`;
  const s = result.summary;
  for (const value of s ? [label,format(s.initialMs),format(s.updateMs),s.dom,format(s.exportMs)] : [label,"BLOCKED","—","—","—"]) {
    row.insertCell().textContent = value;
  }
  status.textContent = s ? `${label} の7回を記録しました。` : result.message;
  start.disabled = false;
  byId("archive").disabled = false;
};
byId("archive").onclick = () => {
  const packet = { schemaVersion:1, userAgent:navigator.userAgent, width,height,devicePixelRatio,
    viewport:[innerWidth,innerHeight], work:"deterministic-line-v1", binding:"browser timing and layout; no GPU completion timer", records };
  download(new Blob([JSON.stringify(packet,null,2)],{type:"application/json"}),"chart-render-measurements.json");
};
