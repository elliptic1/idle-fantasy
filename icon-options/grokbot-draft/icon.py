import json, math, sys
from PIL import Image, ImageDraw
D=json.load(open('swords.json'))
def sword(key):
    return Image.frombytes('RGBA',(24,24),bytes(D[key]['pixels']))
def h(x,y,s=0):
    n=(x*374761393 + y*668265263 + s*1442695041) & 0xffffffff
    n=(n^(n>>13))*1274126177 & 0xffffffff
    return ((n^(n>>16))&0xffff)/65535
def vnoise(x,y,sc,s):
    X,Y=x/sc,y/sc; x0,y0=int(math.floor(X)),int(math.floor(Y)); fx,fy=X-x0,Y-y0
    fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy)
    a,b,c,d=h(x0,y0,s),h(x0+1,y0,s),h(x0,y0+1,s),h(x0+1,y0+1,s)
    return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy
SKY=[(18,14,48),(30,20,74),(52,30,104),(88,40,124),(140,56,128),(200,86,110),(240,138,96),(255,196,120)]
def sky(im,top,bottom,stars=True,seed=1):
    W,H=im.size; px=im.load(); n=len(SKY)
    for y in range(H):
        t=max(0,min(1,(y-top)/(bottom-top)))*(n-1)
        i=int(t); f=t-i
        for x in range(W):
            j=min(n-1,i+1) if ((x+y)%2==0 and f>0.5) or (f>0.75) else i
            if f>0.25 and f<=0.5 and (x%2==0 and y%2==0): j=min(n-1,i+1)
            px[x,y]=SKY[j]+(255,)
    if stars:
        for y in range(int(bottom*0.6)):
            for x in range(W):
                r=h(x,y,seed)
                if r>0.985: px[x,y]=(255,255,230,255)
                elif r>0.975: px[x,y]=(170,170,220,255)
def planet(im,cx,cy,R,seed=3,rim=True):
    W,H=im.size; px=im.load()
    for y in range(H):
        for x in range(W):
            dx,dy=x+0.5-cx,y+0.5-cy; d=math.hypot(dx,dy)
            if d>R: 
                if rim and d<=R+1.0: px[x,y]=(140,220,255,255)
                elif rim and d<=R+2.0:
                    r,g,b,a=px[x,y]; px[x,y]=((r+120)//2,(g+200)//2,(b+255)//2,255)
                continue
            # project to "flat" map coords: compress near limb for curvature feel
            u=cx+dx*(1+0.6*(d/R)**2); v=cy+dy*(1+0.6*(d/R)**2)
            e=vnoise(u,v,11,seed)*0.75+vnoise(u,v,5,seed+9)*0.25
            f=vnoise(u,v,6,seed+5)
            if e<0.36: c=(40,96,200) if e<0.30 else (64,140,224)
            elif e<0.40: c=(232,212,140)
            elif e>0.76: c=(128,116,108) if e<0.81 else (236,236,248)
            elif f>0.62: c=(30,110,60) if h(int(u),int(v),seed+2)>0.3 else (20,80,44)
            else: c=(76,172,72) if (h(int(u),int(v),seed)>0.08) else (110,200,90)
            # limb shading
            k=d/R
            sh=1.0 if k<0.75 else (1-(k-0.75)*1.6)
            # lit from top
            if dy<0 and d>R-1.5: sh=min(1.15,sh+0.25)
            c=tuple(max(0,min(255,int(ch*sh))) for ch in c)
            px[x,y]=c+(255,)
HEROES=[ # hair, tunic, accent
 ((120,60,30),(200,40,40),(240,200,60)),   # warrior
 ((60,60,70),(170,180,200),(60,90,200)),    # knight
 ((40,30,20),(40,140,70),(120,80,40)),      # rogue
 ((240,230,200),(245,245,255),(220,60,90)), # sage
]
SKIN=(250,200,160); OUT=(20,14,30); LEG=(60,40,40)
def hero(px,x,y,k,frame):
    hair,tunic,acc=HEROES[k]
    # 3 wide body at x..x+2, head y..y+1, body y+2..y+3, legs y+4
    pts={(1,0):hair,(0,0):hair,(2,0):hair,(1,1):SKIN,(2,1):SKIN,(0,1):hair,
         (0,2):tunic,(1,2):tunic,(2,2):acc,(0,3):tunic,(1,3):tunic,(2,3):tunic}
    if k==1: pts[(0,0)]=(200,200,220); pts[(1,0)]=(200,200,220); pts[(2,0)]=(200,200,220)
    if k==3: pts[(1,-1)]=tunic
    legs=[(0,4),(2,4)] if frame else [(1,4)]
    for l in legs: pts[l]=LEG
    # outline
    for (a,b) in list(pts):
        for da,db in ((1,0),(-1,0),(0,1),(0,-1)):
            q=(a+da,b+db)
            if q not in pts:
                X,Y=x+q[0],y+q[1]
                try: px[X,Y]=OUT+(255,)
                except IndexError: pass
    for (a,b),c in pts.items():
        try: px[x+a,y+b]=c+(255,)
        except IndexError: pass
def party_on_curve(im,cx,cy,R,xs):
    px=im.load()
    for i,x in enumerate(xs):
        yy=cy-math.sqrt(max(0,R*R-(x+1.5-cx)**2))
        hero(px,x,int(round(yy))-5,i,i%2)
def glow(im,sp,pos,scale,color=(255,240,180),rad=2,alpha=90):
    big=sp.resize((sp.width*scale,sp.height*scale),Image.NEAREST)
    a=big.split()[3]
    g=Image.new('RGBA',big.size,(0,0,0,0)); gp=g.load(); ap=a.load()
    W,H=big.size
    for y in range(H):
        for x in range(W):
            if ap[x,y]: continue
            near=False
            for dy in range(-rad*scale//2,rad*scale//2+1):
                for dx in range(-rad*scale//2,rad*scale//2+1):
                    X,Y=x+dx,y+dy
                    if 0<=X<W and 0<=Y<H and ap[X,Y]: near=True;break
                if near:break
            if near: gp[x,y]=color+(alpha,)
    im.alpha_composite(g,pos); im.alpha_composite(big,pos)
def up(im,n=512): return im.resize((n,n),Image.NEAREST)

def variant_A():  # sword-forward
    im=Image.new('RGBA',(64,64)); sky(im,0,50,seed=11)
    planet(im,32,32+44,30,seed=4)  # top of planet at y=46
    glow(im,sword('alpha|500'),(9,-1),2,color=(170,240,255),rad=1,alpha=110)
    party_on_curve(im,32,76,30,[19,25,31,37])
    return im
def variant_B():  # planet-forward
    im=Image.new('RGBA',(64,64)); sky(im,0,30,seed=5)
    planet(im,32,62,34,seed=8)  # big planet, top y=28
    glow(im,sword('tbse|500'),(36,2),1,color=(255,230,140),rad=2,alpha=120)
    party_on_curve(im,32,62,34,[16,22,28,34])
    return im
def variant_C():  # party-forward, close crop
    im=Image.new('RGBA',(48,48)); sky(im,0,34,seed=7)
    planet(im,24,24+50,30,seed=12)  # top y=44 -> shallow arc
    glow(im,sword('aurora|500'),(10,1),1,color=(220,170,255),rad=1,alpha=120)
    party_on_curve(im,24,74,30,[11,17,23,29])
    return im
def variant_D(key='tbse|500',col=(255,244,190)):
    im=Image.new('RGBA',(64,64)); sky(im,0,40,seed=21)
    glow(im,sword(key),(7,1),2,color=col,rad=1,alpha=70)
    planet(im,32,32+40,32,seed=8)  # top y=40
    party_on_curve(im,32,72,32,[27,32,37,42])
    return im
def variant_E(): return variant_D('alpha|500',(170,240,255))
out={}
for name,fn in (('A-sword',variant_A),('B-planet',variant_B),('D-gold-beacon',variant_D),('E-crystal-beacon',variant_E)):
    im=fn(); out[name]=im; up(im).save(f'icon-{name}-512.png')
sheet=Image.new('RGBA',(4*560,512+200),(245,245,245,255))
for i,(n,im) in enumerate(out.items()):
    big=up(im); m=Image.new('L',(512,512),0); ImageDraw.Draw(m).rounded_rectangle((0,0,511,511),radius=100,fill=255)
    sheet.paste(big,(i*560+24,10),m)
    for j,s in enumerate((96,48)):
        sm=im.resize((s,s),Image.LANCZOS); sheet.paste(sm,(i*560+24+j*120,540))
sheet.save('contact-sheet.png')
