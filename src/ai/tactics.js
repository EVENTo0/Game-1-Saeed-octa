// Decisions change movement only. Perception, shot timing and accuracy are shared.
export function chooseTactic({health,reloading,distance,role}) {
 if(distance>26)return 'pursue';
 if(reloading || health<.34)return 'cover';
 if(distance < (role==='scout'?5:8))return 'withdraw';
 if(role==='scout'&&distance>10)return 'push';
 if(role==='guard'&&distance>15)return 'hold';
 return 'flank';
}
export function steering(tactic,dx,dz,side){
 const d=Math.max(.001,Math.hypot(dx,dz));
 // Far out, a flanker closes in while circling. Orbiting for ever at the edge
 // of its range made it neither a threat nor a target.
 if(tactic==='flank'&&d>14)tactic='press';
 const [forward,lateral]=({hold:[0,0],withdraw:[-.64,.24],cover:[-.72,.44],push:[.8,.34],press:[.66,.3],flank:[.04,.52]})[tactic]??[1,0];
 return {x:(dx*forward-dz*lateral*side)/d,z:(dz*forward+dx*lateral*side)/d};
}
