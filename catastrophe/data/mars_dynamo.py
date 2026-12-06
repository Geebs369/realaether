import numpy as np, json
from scipy.optimize import brentq, minimize
rng=np.random.default_rng(20261206)
G=6.674e-11
R=3389.5e3; M=6.417e23; Rc=1830e3; rho_c=6000.; g=3.71
Mc=4/3*np.pi*Rc**3*rho_c; Mm=M-Mc; Cp=1200.; rho_m=3400.
dcmb=(R-Rc)/1e3
out={'core_mass_kg':Mc,'mantle_mass_kg':Mm,'cmb_depth_km':dcmb}
def mass(L_km,rho=3000.): return np.pi/6*rho*(L_km*1e3)**3
def E(L_km,v_kms): return 0.5*mass(L_km)*(v_kms*1e3)**2
def dT_global(L,v=9.,f=0.5): return f*E(L,v)/(Mm*Cp)
def Rh(L,dT,v=9.,f=0.5):   # radius of a heated hemisphere (K) holding all retained heat at dT
    return (f*E(L,v)/((2/3)*np.pi*rho_m*Cp*dT))**(1/3)/1e3
# --- table
rows=[]
for L in [50,100,200,300,500,800,1200,1600,2400]:
    rows.append(dict(L=L,mass_frac=mass(L)/M,E=E(L,9),dTg=dT_global(L),dTg_lo=dT_global(L,7,.25),dTg_hi=dT_global(L,12,.75),
        Rh500=Rh(L,500),Rh200=Rh(L,200)))
out['table']=rows
# thresholds (global-mean warming needed to cut CMB heat flow by 10% / 40%, boundary-layer dT 200 K central)
for dTbl in (100,200,400):
    for fr in (0.1,0.4):
        need=fr*dTbl
        Lc=brentq(lambda L: dT_global(L)-need,1,5000)
        Llo=brentq(lambda L: dT_global(L,12,.75)-need,1,5000); Lhi=brentq(lambda L: dT_global(L,7,.25)-need,1,5000)
        out[f'L_for_{int(fr*100)}pct_dTbl{dTbl}']=(round(Lc),round(Llo),round(Lhi))
# local reach: L such that 500 K hemisphere reaches CMB depth
out['L_hemisphere500_reaches_CMB']=brentq(lambda L: Rh(L,500)-dcmb,10,5000)
out['L_hemisphere200_reaches_CMB']=brentq(lambda L: Rh(L,200)-dcmb,10,5000)
# --- basin impactor sizes by simple pi-scaling (Croft rim relation + Schmidt-Housen); factor-2 uncertain
def Ltrans(D_rim_km, v=9., ang=45., rho_i=3000., rho_t=2900.):
    Dtc=(D_rim_km/ (1.17*8.**-0.13))**(1/1.13)   # km (Croft 1985, Dc~8 km Mars)
    vv=v*1e3*np.sin(np.radians(ang))
    L=(Dtc*1e3/(1.161*(rho_i/rho_t)**(1/3)*g**-0.22*vv**0.44))**(1/0.78)
    return Dtc,L/1e3
basins={'Isidis':1350,'Argyre':1800,'Hellas':2300,'Utopia':3380,'Borealis':8000}
bs={}
for k,D in basins.items():
    dtc,L=Ltrans(D); bs[k]=dict(rim_km=D,transient_km=round(dtc),L_km=round(L),
        L_range=(round(Ltrans(D,12,60)[1]),round(Ltrans(D,7,30)[1])))
    bs[k]['dTg']=dT_global(L)
out['basins']=bs
# --- stream/disrupted-parent tests
P_obj=1.9e-10   # mean Mars-impact prob per Mars-crossing object per yr (my Opik sums, mars_results.md)
parent_D=900.
res={}
for T in (10e6,30e6,100e6):
    p=P_obj*T
    nmax=(parent_D/100.)**3   # if ENTIRE parent were ground into 100-km pieces
    # realistic: largest fragment 0.5 parent diameter, cumulative slope b: N(>D)=(Dlf/D)^b  (D>=Dlf excluded)
    real={b:((0.5*parent_D/100.)**b) for b in (2.0,2.5,3.0)}
    res[int(T/1e6)]=dict(p_hit_each=p,exp_hits_if_all_100km=nmax*p,exp_hits_realistic={b:n*p for b,n in real.items()},
        pieces_needed_for_5=5/p)
out['disrupted_parent']=res
# --- great-circle test
def sph(lat,lon):
    la,lo=np.radians(lat),np.radians(lon); return np.array([np.cos(la)*np.cos(lo),np.cos(la)*np.sin(lo),np.sin(la)]).T
def dev_of_pole(P,pole): return np.degrees(np.abs(np.arcsin(np.clip(P@pole,-1,1))))
def best_circle(P):
    best=(1e9,None)
    for _ in range(30):
        x0=rng.normal(size=3); 
        f=lambda x: dev_of_pole(P,x/np.linalg.norm(x)).max()
        r=minimize(f,x0,method='Nelder-Mead',options=dict(xatol=1e-4,fatol=1e-4,maxiter=800))
        if r.fun<best[0]: best=(r.fun,r.x/np.linalg.norm(r.x))
    return best
obs=sph(np.array([-42.,13.,47.,-50.]),np.array([70.,88.,110.,-43.5]))   # Hellas, Isidis, Utopia, Argyre (approx centres)
tol,pole=best_circle(obs)
out['great_circle_obs']=dict(max_dev_deg=tol,pole=[float(np.degrees(np.arcsin(pole[2]))),float(np.degrees(np.arctan2(pole[1],pole[0])))])
# (i) four random points: chance best circle fits at least as well
N=3000; c=0
for _ in range(N):
    P=sph(np.degrees(np.arcsin(rng.uniform(-1,1,4))),rng.uniform(0,360,4))
    # fast proxy: circle through two points, evaluate max dev of other two, then minimise
    b=min((dev_of_pole(P,np.cross(P[i],P[j])/np.linalg.norm(np.cross(P[i],P[j]))).max() for i in range(4) for j in range(i+1,4)))
    if b<=tol*1.6 and best_circle(P)[0]<=tol: c+=1
out['p_4random_fit']=c/N
# (ii) look-elsewhere: ~20 giant basins (Frey 2008 lists 20 >1000 km); chance that ANY 4 lie within +-tol of a common great circle
def any4(P,tol):
    n=len(P); best=0
    for i in range(n):
        for j in range(i+1,n):
            pole=np.cross(P[i],P[j]); pole/=np.linalg.norm(pole)
            d=dev_of_pole(P,pole); best=max(best,(d<=tol).sum())
    return best
N2=1500; hit=0
for _ in range(N2):
    P=sph(np.degrees(np.arcsin(rng.uniform(-1,1,20))),rng.uniform(0,360,20))
    if any4(P,tol)>=4: hit+=1
out['p_any4_of20_within_obs_tol']=hit/N2
# also with a looser tolerance 10 deg
hit=0
for _ in range(N2):
    P=sph(np.degrees(np.arcsin(rng.uniform(-1,1,20))),rng.uniform(0,360,20))
    if any4(P,10.)>=4: hit+=1
out['p_any4_of20_within_10deg']=hit/N2
json.dump(out,open('mars_dynamo.json','w'),indent=1,default=float)
print(json.dumps(out,indent=1,default=float))
