#include "../../resources/vendor/deskflow/primary-entry.h"
#include <cassert>
#include <cstdio>
using namespace deskflow_ddc;
int main() {
    // Recorded 2026-11-24 failure: no provider movement to x=3263/3271.
    // A slow crossing at x=1350 must seed the peer at its left edge; the
    // subsequent +1 physical movement must remain adjacent to that entry.
    const Rect visible{0,0,1352,878}, client{0,0,1920,1080};
    double fraction=0;
    assert(!logicalCross(visible,'l',1348,305,1349,305,fraction));
    assert(logicalCross(visible,'l',1349,305,1350,305,fraction));
    int cx=1800, cy=800; // a stale jump position must not be used
    assert(clientEntry(client,'l',fraction,cx,cy));
    assert(cx==2 && cy==375);
    assert(cx+1==3); // not 1918/1919
    assert(clientEntry(client,'l',fraction,cx,cy,120));
    assert(cx==122); // preserve fast physical overshoot, not just its height
    for (const char side : {'l','r','t','b'}) {
        for (const int speed : {1,10,200,2000}) {
            const Rect r{-100,-200,800,600};
            int px=698,py=100,nx=698+speed,ny=100;
            if (side=='r') {px=-98;nx=px-speed;}
            if (side=='t') {px=100;nx=100;py=398;ny=py+speed;}
            if (side=='b') {px=100;nx=100;py=-198;ny=py-speed;}
            assert(logicalCross(r,side,px,py,nx,ny,fraction));
            assert(clientEntry({-1920,50,1920,1080},side,fraction,cx,cy));
            assert(contains({-1920,50,1920,1080},cx,cy));
            if(side=='l') assert(cx==-1918);
            if(side=='r') assert(cx==-2);
            if(side=='t') assert(cy==52);
            if(side=='b') assert(cy==1128);
        }
    }
    assert(!logicalCross(visible,'l',1350,305,1349,305,fraction)); // returning
    assert(!logicalCross(visible,'l',1349,877,1351,2000,fraction)); // below panel
    assert(!logicalCross(visible,'l',1600,305,1610,305,fraction)); // already outside
    assert(!clientEntry(client,'l',NAN,cx,cy));
    const Rect all{0,0,3432,1160}, retained{0,0,1512,982};
    for (const char side : {'l','r','t','b'}) {
        int x=3431, y=580;
        if (side=='r') { x=0; y=1100; }
        if (side=='t') { x=2400; y=1159; }
        if (side=='b') { x=2400; y=0; }
        assert(primaryEntry(all,retained,side,x,y));
        assert(contains(retained,x,y));
    }
    int x=3426,y=600;
    assert(primaryEntry(all,retained,'l',x,y));
    assert(x==1505 && y==508); // preserve the incoming fraction and overshoot
    int visibleX=1400,visibleY=300;
    assert(!primaryEntry(all,retained,'l',visibleX,visibleY));
    assert(visibleX==1400 && visibleY==300);
    int negativeX=1919,negativeY=439;
    assert(primaryEntry({-800,-400,2720,1680},{-800,-400,800,600},'l',negativeX,negativeY));
    assert(negativeX==-2 && negativeY>=-398 && negativeY<=198);
    int staleX=3000,staleY=600;
    assert(!primaryEntry(all,{5000,0,800,600},'l',staleX,staleY));
    assert(staleX==3000 && staleY==600);
    // Mixed effective resolutions: only each panel's coordinate bounds enter
    // the mapping. Scale factors must not be applied a second time.
    for (const int width : {1920,2560,3840}) {
        for (const int height : {1080,1440,2160}) {
            const Rect a{-3840,50,3840,2160}, b{0,-100,double(width),double(height)};
            assert(logicalCross(a,'l',-3,1528,-2,1528,fraction));
            assert(clientEntry(b,'l',fraction,cx,cy));
            assert(cx==2 && cy==int(std::lround(-100+1478.0/2159*(height-1))));
            int backX=3839,backY=1478;
            assert(primaryEntry({-3840,50,7680,2160},a,'l',backX,backY));
            assert(backX==-2 && contains(a,backX,backY));
        }
    }
    puts("primary entry geometry passed; no input posted");
}
