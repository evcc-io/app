#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

// Objective-C because the API needs the iOS 27.1 SDK: unlike Swift, the
// preprocessor can check the SDK version, so older Xcodes still build the app.
@interface FoldRegionQuery : NSObject

/// Frame of the fold in the view's coordinates, CGRectNull if there is none.
+ (CGRect)foldFrameInView:(UIView *)view isActive:(BOOL *)isActive;

/// Whether the system places bars on the side of the display here.
+ (BOOL)hasVerticalBarInView:(UIView *)view;

@end

NS_ASSUME_NONNULL_END
