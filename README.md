# expo-widgets — `getInstances()` returns activities belonging to other factories

Minimal reproduction for `LiveActivityFactory.getInstances()` returning **every** live
activity in the app, regardless of which factory it is called on, relabelled with the
calling factory's name.

- `expo-widgets`: 57.0.7
- `@expo/ui`: ~57.0.8
- Expo SDK: 57.0.9
- React Native: 0.86.2
- Platform: iOS (needs iOS 16.1+; a simulator is enough)

## Run

```bash
npm install
npx expo run:ios
```

The app also runs the sequence automatically ~1.5s after mount and logs each step with a
`[REPRO]` prefix, so the counts are visible in the Metro/console output without tapping
anything. The buttons do the same thing manually.

## Steps

The app registers **two** Live Activities with different names:

```ts
const factoryA = createLiveActivity<Props>('ActivityA', LayoutA);
const factoryB = createLiveActivity<Props>('ActivityB', LayoutB);
```

Then, in order:

1. Tap **1. factoryA.start()** — starts one activity, on factory **A** only.
2. Tap **2. count getInstances() on A and B**.
3. Tap **3. factoryB.getInstances()[0].update()**.

## Expected

```
factoryA.getInstances().length = 1
factoryB.getInstances().length = 0
```

Step 3 should find nothing to update, because factory B never started an activity.

## Actual

```
factoryA.getInstances().length = 1
factoryB.getInstances().length = 1     <-- B sees A's activity
```

Step 3 succeeds and **overwrites activity A's content**. The Live Activity keeps
rendering layout **A** (rendering does discriminate by name) while now displaying the
props factory **B** wrote.

## Cause

`ios/LiveActivityFactory.swift:42-48` maps every activity of the shared attributes type
and stamps the *calling* factory's name onto each wrapper, with no `name` predicate and
no `activityState` predicate:

```swift
func getInstances() throws -> [LiveActivity] {
  guard #available(iOS 16.1, *) else { throw LiveActivitiesNotSupportedException() }

  return Activity<LiveActivityAttributes>.activities.map { activity in
    LiveActivity(id: activity.id, name: name)
  }
}
```

The discriminator is already persisted — `ios/Widgets/WidgetLiveActivity.swift:6-11`:

```swift
struct LiveActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var name: String
    var props: String
  }
}
```

and the rendering path already uses it (`WidgetLiveActivity.swift:28`, `:35`, `:59`).
Only recovery does not.

A JS consumer cannot filter the list itself: `NativeLiveActivity` exposes only
`update`, `end` and `getPushToken` — no `id`, no `name`, no `activityState`.

## Suggested fix

```swift
return Activity<LiveActivityAttributes>.activities
  .filter { $0.content.state.name == name }
  .filter { $0.activityState == .active }
  .map { LiveActivity(id: $0.id, name: name) }
```

---

## Scenario 2 — the Lock Screen banner is never given the start URL

`factoryA.start(props, url)` is called with `expowidgetsrepro://opened-from-live-activity`.

**Expected:** tapping the Live Activity on the Lock Screen opens the app at that URL.

**Actual:** the Lock Screen banner has no URL at all. In
`ios/Widgets/WidgetLiveActivity.swift`, `.widgetURL(...)` is chained onto the value
returned by the `dynamicIsland:` closure, outside the `ActivityConfiguration` content
closure that builds the banner:

```swift
ActivityConfiguration(for: LiveActivityAttributes.self) { context in
  ...
  LiveActivityBannerView(context: context, nodes: nodes)   // <- no .widgetURL
} dynamicIsland: { context in
  ...
  return DynamicIsland { ... }
    .widgetURL(getLiveActivityUrl(forName: context.state.name))   // <- only here
}
```

So only the Dynamic Island can ever receive it. Unchanged in 57.0.7.

On 55.x it is moot anyway, because `getLiveActivityUrl` cannot read what
`LiveActivityFactory` wrote (see Scenario 3).

## Scenario 3 — the start URL is write-only on 55.x, and is never cleared

`ios/LiveActivityFactory.swift`:

```swift
if let url {
  WidgetsStorage.set(url.absoluteString, forKey: "__expo_widgets_live_activity_\(name)_url")
}
```

Two problems:

1. **55.x only:** it is written with `WidgetsStorage.set(_ value: String, ...)` and read
   back by `Widgets/Utils.swift` with `getData(forKey:)`. A `String` in `UserDefaults`
   is not retrievable as `Data`, so `getLiveActivityUrl` always returns `nil`. Fixed in
   56.0.0, which switched the read to `getString`. Never backported to 55.x.
2. **All versions through 57.0.7:** the key is written only when `url` is non-nil and is
   never cleared. A later `start(props)` with no URL inherits the previous one, and two
   activities of the same name share whichever was stored last.
