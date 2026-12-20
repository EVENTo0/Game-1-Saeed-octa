import * as T from 'three';
import {buildBuggy} from '../vehicles/buggyView.js';
import {routeX,heightAt} from './race.js';

const tau=Math.PI*2;
const xAt=(d,id)=>routeX(d,id);
const angle=(d,id)=>-Math.atan((xAt(d+1,id)-xAt(d-1,id))/2);
const slope=d=>Math.atan((heightAt(d+1)-heightAt(d-1))/2);

function canvasMap(w,h,paint){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;paint(canvas.getContext('2d'));
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return map;
}
function geometry(positions,colors,indices){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();return g;
}
export class RallyWorld {
  constructor(course){
    const id=course.id, night=id==='fort',sunset=id==='mirfa';
    const length=course.gap*course.targets.length;
    const scene=this.scene=new T.Scene();
    this.camera=new T.PerspectiveCamera(62,1,0.1,650);
    this.id=id;
    this.buggy=buildBuggy();
    scene.add(this.buggy.root);
    this.buggy.root.rotation.order='YXZ';
    const sun=new T.DirectionalLight(night?0xa3b5ff:sunset?0xffc287:0xffe6c4,2.75);
    sun.position.set(-45,48,30);
    scene.add(sun,new T.HemisphereLight(night?0x859cfc:sunset?0xffd9db:0xfff5ff,0xbc846d,1.85));
    scene.fog=new T.FogExp2(night?0x66368b:sunset?0xf29480:0xffcf9b,.0086);
    this.sky=new T.Mesh(new T.SphereGeometry(540,48,24),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,uniforms:{
        top:{value:new T.Color(night?0x0a072a:sunset?0x3a285e:0x156caa)},mid:{value:new T.Color(night?0x422693:sunset?0xf27977:0x79d8ef)},
        low:{value:new T.Color(night?0xf4769c:sunset?0xffbd71:0xffd7a4)}},
      vertexShader:'varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec3 v; uniform vec3 top,mid,low;void main(){
        vec3 p=normalize(v); float y=max(0.,p.y);
        vec3 col=mix(low,mid,smoothstep(.00,.17,y));col=mix(col,top,smoothstep(.09,.56,y));
        float d=distance(p,normalize(vec3(-.37,.17,-1.)));
        if(top.r<.006){
          vec2 tile=p.xy*156.;
          float rnd=fract(sin(dot(floor(tile),vec2(112.7,92.1)))*43758.54);
          col+=vec3(1.2)*step(.962,rnd)*(1.-smoothstep(.015,.18,length(fract(tile)-.5)))*smoothstep(.06,.25,p.y);
        }
        col+=vec3(1.,.52,.18)*.5*exp(-6.*d);
        col=mix(col,vec3(1.,.96,.67),1.-smoothstep(.062,.064,d));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
    }));
    scene.add(this.sky);
    let seed=372;
    const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const sand=night?0x664985:sunset?0xb66043:0xebae61;
    const cols=[-230,-160,-115,-80,-62,-45,-35,-28,-22,-18,-13,-10,-8.7,-8.25,-8,-6,-4,-3.5,-1,1,3.5,4,6,8,8.25,8.7,10,13,18,22,28,35,45,62,80,115,160,230];
    const ps=[],cs=[],ix=[];
    for(let d=-48,row=0;d<=length+270;d+=3,row++){
      const center=xAt(d,id);
      for(let j=0;j<cols.length;j++){
        const x=cols[j],r=Math.abs(x);
        const y=heightAt(d)+Math.max(0,r-10)*(.15+.1*Math.cos(d*.039+x*.08)+.085*Math.sin(d*.063-x*.111));
        ps.push(center+x,y,-d);
        const c=new T.Color(r===8.25?(night?0x32efff:0xffda78):r<=8?(night?0x473461:sunset?0x98444a:0xbc7344):sand);
        c.multiplyScalar((.95+.1*rand())*(r===4?.75:1));cs.push(c.r,c.g,c.b);
        if(row && j){
          const v=row*cols.length+j,w=v-cols.length;
          ix.push(w-1,w,v,v,v-1,w-1);
        }
      }
    }
    scene.add(new T.Mesh(geometry(ps,cs,ix),new T.MeshLambertMaterial({vertexColors:true,flatShading:true})));
    const primitives={box:new T.BoxGeometry(),rock:new T.DodecahedronGeometry(.5),trunk:new T.CylinderGeometry(.34,.5,1,8),leaf:new T.OctahedronGeometry(.5),ball:new T.SphereGeometry(.5,12,8)};
    const groups={};
    const put=(type,c,x,y,z,w,h,l,rx=0,ry=0,rz=0)=>{
      const m=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz,'YXZ')),new T.Vector3(w,h,l));
      (groups[type]??=[]).push([m,c]);
    };
    // Road markers, palm groves, rock outcrops and crenellated watchtowers.
    for(let d=-12;d<length+140;d+=6)for(const side of [-1,1]){
      const x=xAt(d,id),y=heightAt(d),z=-d;
      put('box',night?(d%12?0xff71fc:0x43efff):d%12?0xffedd0:0xd63d37,x+8.45*side,y+.15,z,.26,.33,2.9,0,angle(d,id));
      if(d%18===0){
        const a=x+side*9.1;
        put('box',0x462e41,a,y+.77,z,.13,1.6,.13);
        put('box',0xffca49,a,y+1.25,z,.42,.55,.22);
      }
      const b=x+side*(13+rand()*15);
      if(rand()<.56)put('rock',rand()<.5?0x9a5543:0xca7852,b,y+.4,z,3+rand()*8,2+rand()*8,4+rand()*5,0,rand()*tau);
      if(rand()<.27){
        const a=x+side*(11+rand()*4),h=4+rand()*4;
        put('trunk',0x784535,a,y+h/2,z,.61,h,.61);
        for(let k=0;k<8;k++){
          const t=k*tau/8;
          put('leaf',k%2?0x247467:0x488641,a+Math.sin(t)*1.18,y+h,z+Math.cos(t)*1.18,1.1,.65,4.2,k%2?.3:-.32,t);
        }
      }
      if(d%126===0){
        const q=x+side*22;
        put('trunk',0xd58a5b,q,y+4,z,10,18,10);
        put('trunk',0x8d493e,q,y+13,z,10,1,10);
        for(let k=0;k<12;k++){
          const t=k*tau/12;
          put('box',0xf1b77b,q+Math.sin(t)*3.65,y+14,z+Math.cos(t)*3.65,1.1,1.8,.9,0,t);
          put('box',0x472941,q+Math.sin(t)*3.88,y+10,z+Math.cos(t)*3.88,.42,1.55,.5,0,t);
        }
      }
    }
    if(night){
      const glow=new T.MeshBasicMaterial({color:0x59ffeb,toneMapped:false});
      const lamps=new T.InstancedMesh(new T.SphereGeometry(.26,6,4),glow,2*(Math.ceil((length+100)/12)));
      let i=0;
      for(let d=0;d<length+100;d+=12)for(const side of [-1,1]){
        lamps.setMatrixAt(i++,new T.Matrix4().makeTranslation(xAt(d,id)+side*8.4,heightAt(d)+.55,-d));
      }
      scene.add(lamps);
      const light=new T.PointLight(0xc4ffff,35,11);
      light.position.set(0,1.5,-2.2);this.buggy.root.add(light);
    }
    const panels=[];
    for(let i=0;i<course.targets.length;i++){
      const d=course.gap*(i+1),x=xAt(d,id)+course.targets[i],y=heightAt(d),z=-d;
      const end=i===course.targets.length-1;
      for(const side of [-1,1]){
        const a=x+side*(course.width+1.2);
        put('box',0x2c183b,a,y+2.45,z,.48,5,.57);
        put('box',end?0xffce47:0x14fcd2,a,y+2.4,z+.33,.22,4.65,.1);
        for(let k=0;k<3;k++)put('box',0xffcd58,a+side*.39,y+.42+k*.48,z,.5,.22,.75,0,0,-side*.48);
      }
      const map=canvasMap(512,80,c=>{
        c.fillStyle='#231632';c.fillRect(0,0,512,80);c.fillStyle=end?'#ffbf45':'#44ffe0';
        for(let x=0;x<512;x+=20)if(x<130||x>365)for(let j=0;j<4;j++)if((j+x/20)%2===0)c.fillRect(x,20*j,20,20);
        c.font='900 italic 60px sans-serif';c.textAlign='center';c.fillText(end?'FINISH':String(i+1).padStart(2,'0'),256,62);
      });
      const panel=new T.Mesh(new T.PlaneGeometry(2*course.width+3,1.28),new T.MeshBasicMaterial({map,toneMapped:false}));
      panel.position.set(x,y+5,z);scene.add(panel);panels.push(panel);
    }
    this.panels=panels;
    for(const [key,list] of Object.entries(groups)){
      const mesh=new T.InstancedMesh(primitives[key],new T.MeshLambertMaterial({flatShading:true}),list.length);
      list.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,new T.Color(c));});
      scene.add(mesh);
    }
    const shadow=canvasMap(64,64,c=>{
      const grad=c.createRadialGradient(32,32,0,32,32,32);
      grad.addColorStop(0,'#221322ef');grad.addColorStop(.53,'#321933c9');grad.addColorStop(1,'#24122d00');c.fillStyle=grad;c.fillRect(0,0,64,64);
    });
    const mesh=new T.Mesh(new T.PlaneGeometry(3.9,5.3),new T.MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false}));
    mesh.rotation.x=-Math.PI/2;mesh.position.y=.085;this.buggy.root.add(mesh);
    // Driver, tail lights and striped rear spoiler.
    const parts=[];
    const part=(geo,color,x,y,z)=>{
      const obj=new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.46}));
      obj.position.set(x,y,z);this.buggy.root.add(obj);parts.push(obj);return obj;
    };
    part(new T.SphereGeometry(.275,14,10),0x583dcc,-.32,1.42,.21);
    part(new T.BoxGeometry(.48,.46,.42),0x392b64,-.32,1.08,.22);
    part(new T.BoxGeometry(2.12,.09,.38),0x28203d,0,1.44,1.52);
    part(new T.BoxGeometry(2.12,.063,.04),0xeeb941,0,1.45,1.73);
    this.lights=[];
    for(const side of [-1,1]){
      part(new T.BoxGeometry(.12,.61,.21),0x251a38,side*.6,1.12,1.45);
      this.lights.push(part(new T.BoxGeometry(.52,.12,.16),0xfd3945,side*.54,.87,1.61));
    }
    this.dust=new T.InstancedMesh(new T.IcosahedronGeometry(.5,0),new T.MeshBasicMaterial({color:0xffddad,transparent:true,opacity:.27,depthWrite:false}),32);
    this.dust.frustumCulled=false;scene.add(this.dust);
    this.tmp=new T.Matrix4();
    this.car={pos:new T.Vector3(),speed:0,yaw:0,steerAngle:0};
    this.owned=parts.concat(mesh);
  }
  // Bake a single tinted silhouette from the local car. No extra lights, shadows
  // or collision body. The source buggy retains ownership of its geometries.
  createGhost() {
    const positions = [];
    const car = this.buggy.root;
    car.updateWorldMatrix(true, true);
    const inv = car.matrixWorld.clone().invert(), v = new T.Vector3();
    car.traverse(o => {
      if (!o.isMesh || o.material.transparent || !o.visible) return;
      const geometry = o.geometry, pos = geometry.attributes.position;
      const tx = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      const idx = geometry.index;
      for (let i = 0; i < (idx ? idx.count : pos.count); i++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(tx);
        positions.push(v.x, v.y, v.z);
      }
    });
    const shape = new T.BufferGeometry();
    shape.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    this.ghost = new T.Mesh(shape, new T.MeshBasicMaterial({
      color: 0x29f5ff, transparent: true, opacity: .32, depthWrite: false
    }));
    this.scene.add(this.ghost);
  }
  draw(r,renderer,t,rival=null,side=0){
    const d=r.distance,id=this.id,c=this.camera,b=this.car;
    const x=xAt(d,id)+r.offset,y=heightAt(d);
    b.pos.set(x,y,-d);b.yaw=angle(d,id)-r.vx*.025;
    b.speed=r.speed;b.steerAngle=-r.vx*.045;
    if (this.ghost) this.ghost.visible = false;
    if (rival) {
      const gd = rival.distance, gap = Math.hypot(gd - d, rival.offset - r.offset);
      if (gap > 1.4 && gd >= d - 2 && gd < d + 95) {
        if (!this.ghost) this.createGhost();
        const g = this.ghost;
        g.visible = true;
        g.position.set(xAt(gd, id) + rival.offset, heightAt(gd), -gd);
        g.rotation.set(slope(gd), angle(gd, id) - rival.vx * .025, -rival.vx * .008, 'YXZ');
        g.material.opacity = .42 * Math.min(1, (gap - 1.4) / 2.5, (95 - (gd - d)) / 15);
      }
    }
    this.buggy.update(b,t);
    this.buggy.root.rotation.x=slope(d);
    this.buggy.root.rotation.z=-r.vx*.008;
    for(const light of this.lights)light.material.emissive.set(r.boost?0x1bfeff:0xff2026);
    this.dust.visible=r.speed>4;this.dust.material.color.set(r.boost?0x76ffff:0xffddad);
    for(let i=0;i<32;i++){
      const life=(t*1.7+i*.314159)%1,back=1+life*5;
      const size=.24+life*.74;
      this.tmp.makeScale(size,size*.74,size).setPosition(xAt(d-back,id)+r.offset+(i%2?1:-1)*(1+life*.85)-life*r.vx*.28,heightAt(d-back)+.25+life*.67,back-d);
      this.dust.setMatrixAt(i,this.tmp);
    }
    this.dust.instanceMatrix.needsUpdate=true;
    c.aspect=innerWidth/innerHeight;
    c.fov=57+r.speed*.24+(r.boost?3:0);
    c.position.set(xAt(d-6.4,id)+r.offset*.84,y+3.25,-d+6.4);
    c.lookAt(xAt(d+11,id)+r.offset*.59,heightAt(d+11)+.05,-d-11);
    if (side) {
      const shift = side * Math.min(innerWidth * .225, 230);
      c.setViewOffset(innerWidth,innerHeight,shift,0,innerWidth,innerHeight);
    } else if (c.view?.enabled) c.clearViewOffset();
    c.updateProjectionMatrix();
    this.sky.position.copy(c.position);
    renderer.render(this.scene,c);
  }
  dispose(){
    for(const obj of this.owned){obj.geometry.dispose();obj.material.map?.dispose();obj.material.dispose();}
    this.scene.remove(this.buggy.root);this.buggy.dispose();
    this.scene.traverse(o=>{
      if(o.isInstancedMesh)o.dispose();
      o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();
    });
  }
}
