#import "FoldRegionQuery.h"

@implementation FoldRegionQuery

+ (CGRect)foldFrameInView:(UIView *)view isActive:(BOOL *)isActive
{
  *isActive = NO;
#if __IPHONE_OS_VERSION_MAX_ALLOWED >= 270100
  if (@available(iOS 27.1, *)) {
    UIViewReservedRegion *fold =
        [view reservedRegionsOfKind:[UIViewReservedRegionKind divisionRegionKind]
                            options:UIViewReservedRegionQueryOptionsIncludeInactive]
            .firstObject;
    if (fold) {
      *isActive = fold.isActive;
      return fold.frame;
    }
  }
#endif
  return CGRectNull;
}

+ (BOOL)hasVerticalBarInView:(UIView *)view
{
#if __IPHONE_OS_VERSION_MAX_ALLOWED >= 270100
  if (@available(iOS 27.1, *)) {
    return view.traitCollection.verticalBarEdge != UIVerticalBarEdgeUnspecified;
  }
#endif
  return NO;
}

@end
