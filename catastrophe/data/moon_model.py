import numpy as np, json
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
R=1737.4e3; M=7.346e22; rho_mean=3345.56
out={}
# (1) hollow-shell moment of inertia  I/MR^2 = 0.4 (1-x^5)/(1-x^3), x=r_in/R  (uniform shell)
x=np.linspace(0,0.995,400); I_hollow=0.4*(1-x**5)/(1-x**3)
obs=0.392728; obs_err=0.000012
out['hollow_I_at']={str(k):float(0.4*(1-k**5)/(1-k**3)) for k in (0.0,0.1,0.3,0.5,0.8,0.95)}
# (2) layered model: core (radius rc, density rho_c) + uniform mantle/crust with density chosen to match mean density
def layered(rc,rho_c,tc=0.,rho_cr=2550.):
    V=4/3*np.pi*R**3; Vc=4/3*np.pi*rc**3; rcr=R-tc; Vcr=4/3*np.pi*(R**3-rcr**3)
    Mc=Vc*rho_c; Mcr=Vcr*rho_cr; Vm=V-Vc-Vcr
    rho_m=(rho_mean*V-Mc-Mcr)/Vm
    sph=lambda rho,r1,r2: 0.4*rho*4/3*np.pi*(r2**5-r1**5)
    I=0.4*Mc*rc**2+sph(rho_m,rc,rcr)+sph(rho_cr,rcr,R)
    return I/(rho_mean*V*R**2), Mc/(rho_mean*V), rho_m
rows=[]
for rc in (200e3,330e3,380e3):
    for rho_c in (5000,6000,7000):
        I,mf,rm=layered(rc,rho_c); rows.append(dict(rc_km=rc/1e3,rho_c=rho_c,I=float(I),core_mass_frac=float(mf),rho_mantle=float(rm)))
out['layered']=rows
I3,mf3,rm3=layered(330e3,6000,38e3); out['layered_3layer_330_38']=dict(I=float(I3),core_frac=float(mf3),rho_mantle=float(rm3))
I4,_,_=layered(380e3,6000,43e3); out['layered_3layer_380_43']=float(I4)
# simple scan: which (rc, rho_c) match observed I within 0.001?
# (3) free-surface seismic toy: 2-D diffusion energy envelope with intrinsic Q
def env(t,r,D,Q,f=1.0):
    return (1/t)*np.exp(-r**2/(4*D*t))*np.exp(-2*np.pi*f*t/Q)
t=np.linspace(5,4*3600,6000)
r=75.; tp=7*60.
# D from peak time ignoring attenuation: t_peak = r^2/(4D)
from scipy.optimize import brentq
f_=lambda D_: (-1/tp + r**2/(4*D_*tp**2) - 2*np.pi*1.0/4000)
D=brentq(f_,0.1,50)
curves={}
for name,Q,Dd in (('Moon, Q=4000',4000,D),('Moon, Q=2000',2000,D),('Earth-like crust, Q=200 (same scattering)',200,D)):
    e=env(t,r,Dd,Q); curves[name]=e/e.max()
# durations until envelope falls to 1% of peak (after the peak)
dur={}
for k,e in curves.items():
    ip=np.argmax(e); idx=np.where(e[ip:]<0.01)[0]
    dur[k]=float(t[ip+idx[0]]/60) if len(idx) else None
out['coda_toy_minutes_to_1pct']=dur; out['toy_D_km2_s']=float(D)
# amplitude (not energy) e-fold time and energy e-fold time for Q
out['tau_energy_s']={str(Q):Q/(2*np.pi*1.0) for Q in (200,2000,4000)}
fig,ax=plt.subplots(1,2,figsize=(13,5.2))
a=ax[0]
a.plot(x,I_hollow,color='#c0392b',lw=2.5,label='Uniform shell with a central void')
a.axhline(0.4,color='gray',ls='--',lw=1); a.text(0.99,0.4045,'solid uniform ball = 0.400',fontsize=9,color='gray',ha='right')
a.axhspan(obs-obs_err*20,obs+obs_err*20,color='#1f77b4',alpha=.9)
a.annotate('Moon, measured (GRAIL + laser ranging)\n0.3927 ± 0.00001',xy=(0.5,obs),xytext=(0.30,0.352),fontsize=10,color='#1f77b4',arrowprops=dict(arrowstyle='->',color='#1f77b4'))
a.axhline(0.3307,color='green',ls=':',lw=1.5); a.text(0.01,0.3325,'Earth = 0.331 (big dense core)',fontsize=9,color='green')
for (rc,rho,lab) in ((330e3,5500,'core 330 km model'),):
    I,_,_=layered(rc,rho,38e3); a.plot([0],[I],'o',color='#1f77b4'); a.annotate('layered model: 330 km core\n+ 38 km light crust\n(0.394)',xy=(0,I),xytext=(0.07,0.363),fontsize=9,arrowprops=dict(arrowstyle='->'))
a.set_xlabel('void radius / Moon radius'); a.set_ylabel('moment of inertia factor  I / (M R²)')
a.set_title('Hollow Moon? Any hollow makes I go UP; the Moon is below 0.4',fontsize=11)
a.set_ylim(0.32,0.68); a.grid(alpha=.25); a.legend(loc='upper left',fontsize=9)
b=ax[1]
for (k,e),c in zip(curves.items(),('#1f77b4','#5dade2','#e67e22')):
    b.plot(t/60,e,color=c,lw=2.2,label=f'{k}: ~{dur[k]:.0f} min to fade to 1%')
b.set_xlim(0,70); b.set_ylim(0,1.28); b.set_xlabel('minutes after impact'); b.set_ylabel('relative signal strength (toy model)')
b.set_title('Ringing without a hollow: scattering + very low loss (illustration)',fontsize=11)
b.axvspan(0,7,color='gray',alpha=.08); b.text(7.5,0.55,'shaded: ~7 min build-up\n(observed, Apollo 12 LM)',fontsize=9)
b.legend(fontsize=8.5,loc='upper right'); b.grid(alpha=.25)
fig.text(0.5,0.005,'Toy model: 2-D diffusion of energy from a point source 75 km away, diffusivity set so the peak arrives at 7 min, plus intrinsic attenuation at 1 Hz. Illustration, not a fit.',ha='center',fontsize=8,color='#555')
plt.tight_layout(rect=(0,0.03,1,1)); plt.savefig('fig10_moon_ringing_hollow_test.png',dpi=140)
json.dump(out,open('moon_model.json','w'),indent=1,default=float); print(json.dumps(out,indent=1,default=float))
