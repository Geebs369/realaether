import numpy as np, json
rng=np.random.default_rng(7)
def sph(lat,lon):
    la,lo=np.radians(lat),np.radians(lon); return np.array([np.cos(la)*np.cos(lo),np.cos(la)*np.sin(lo),np.sin(la)]).T
def cnt(P,tol):
    n=len(P); best=0
    for i in range(n):
        for j in range(i+1,n):
            pole=np.cross(P[i],P[j]); pole/=np.linalg.norm(pole)
            d=np.degrees(np.abs(np.arcsin(np.clip(P@pole,-1,1)))); best=max(best,(d<=tol).sum())
    return best
res={}
N=1500
for tol in (2,3,5.4):
    cs=[]
    for _ in range(N):
        P=sph(np.degrees(np.arcsin(rng.uniform(-1,1,20))),rng.uniform(0,360,20)); cs.append(cnt(P,tol))
    cs=np.array(cs); res[tol]={'P>=4':float((cs>=4).mean()),'P>=5':float((cs>=5).mean()),'mean_best':float(cs.mean())}
print(res); json.dump(res,open('gc2.json','w'))
