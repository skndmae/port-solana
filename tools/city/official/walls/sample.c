// reads the walls of the photo model: for every steep bit of it, finds the building wall it belongs to and notes the photo colour there
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
typedef struct{int body,j;float x0,y0,x1,y1,z0,zb,z1;} W;   // z0 ground, z1 top (lower of the two ends)
static W*w;static int nw,*cell,*nxt,*ref,nr,GX,GY;static double gx0,gy0;
#define CS 2.0
void walls(int n,const int*body,const short*j,const float*xy,const float*z,double x0,double y0,double x1,double y1){
 w=malloc(n*sizeof(W));nw=n;gx0=x0;gy0=y0;GX=(int)((x1-x0)/CS)+1;GY=(int)((y1-y0)/CS)+1;cell=malloc(sizeof(int)*(size_t)GX*GY);memset(cell,-1,sizeof(int)*(size_t)GX*GY);
 int cap=1<<22;nxt=malloc(cap*4);ref=malloc(cap*4);nr=0;
 for(int i=0;i<n;i++){W*q=w+i;q->body=body[i];q->j=j[i];q->x0=xy[4*i];q->y0=xy[4*i+1];q->x1=xy[4*i+2];q->y1=xy[4*i+3];q->z0=z[3*i];q->zb=z[3*i+1];q->z1=z[3*i+2];
  double L=hypot(q->x1-q->x0,q->y1-q->y0);int m=(int)(L/1.0)+1,last=-1;
  for(int k=0;k<=m;k++){int cx=(int)((q->x0+(q->x1-q->x0)*k/m-gx0)/CS),cy=(int)((q->y0+(q->y1-q->y0)*k/m-gy0)/CS);if(cx<0||cy<0||cx>=GX||cy>=GY)continue;int c=cy*GX+cx;if(c==last)continue;last=c;
   if(nr==cap){cap*=2;nxt=realloc(nxt,cap*4);ref=realloc(ref,cap*4);}ref[nr]=i;nxt[nr]=cell[c];cell[c]=nr++;}}}
// vertices: 3 per triangle, x y in metres from the origin of the map; img RGB tw x th. out: wall, r,g,b, u along the wall, height above ground (up to cap)
int tile(int nv,const double*P,const float*uv,const unsigned char*img,int tw,int th,double step,double maxd,double dz,int cap,int*oi,float*of){
 int n=0;
 for(int t=0;t+2<nv;t+=3){const double*a=P+3*t,*b=a+3,*c=b+3;double ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  double nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,A=sqrt(nx*nx+ny*ny+nz*nz);if(A<1e-9)continue;nx/=A;ny/=A;nz/=A;A*=.5;if(fabs(nz)>.4)continue;double hl=hypot(nx,ny);nx/=hl;ny/=hl;
  double want=A/(step*step);int m=(int)want;if((rand()/(double)RAND_MAX)<want-m)m++;
  for(int k=0;k<m;k++){double r1=sqrt(rand()/(double)RAND_MAX),r2=rand()/(double)RAND_MAX,wa=1-r1,wb=r1*(1-r2),wc=r1*r2;
   double x=wa*a[0]+wb*b[0]+wc*c[0],y=wa*a[1]+wb*b[1]+wc*c[1],z=wa*a[2]+wb*b[2]+wc*c[2]-dz;
   int cx=(int)((x-gx0)/CS),cy=(int)((y-gy0)/CS);double best=maxd;int bi=-1;double bu=0;
   for(int yy=cy-1;yy<=cy+1;yy++)for(int xx=cx-1;xx<=cx+1;xx++){if(xx<0||yy<0||xx>=GX||yy>=GY)continue;for(int e=cell[yy*GX+xx];e>=0;e=nxt[e]){W*q=w+ref[e];
     double ex=q->x1-q->x0,ey=q->y1-q->y0,L=hypot(ex,ey);if(L<.8)continue;ex/=L;ey/=L;double d=nx*ey-ny*ex; /* outward normal of a ring that runs counter-clockwise is (ey,-ex) */
     if(fabs(d)<.8)continue;double px=x-q->x0,py=y-q->y0,s=px*ex+py*ey;if(s<.2||s>L-.2)continue;double o=fabs(px*ey-py*ex);if(o<best&&z>q->z0-1&&z<q->z1+1){best=o;bi=ref[e];bu=d>0?s:-s;}}}
   if(bi<0)continue;double u=wa*uv[2*t]+wb*uv[2*t+2]+wc*uv[2*t+4],v=wa*uv[2*t+1]+wb*uv[2*t+3]+wc*uv[2*t+5];int px=(int)(u*tw),py=(int)(v*th);if(px<0||py<0||px>=tw||py>=th)continue;const unsigned char*p=img+3*(py*tw+px);
   if(n==cap)return n;oi[n]=bi;float*f=of+5*n;f[0]=p[0];f[1]=p[1];f[2]=p[2];f[3]=bu;f[4]=z-w[bi].z0;n++;}}
 return n;}
