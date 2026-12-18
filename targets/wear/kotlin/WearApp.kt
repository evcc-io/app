package io.evcc.wear

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.wear.compose.foundation.ExperimentalWearFoundationApi
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.foundation.pager.HorizontalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.CompactChip
import androidx.wear.compose.material.HorizontalPageIndicator
import androidx.wear.compose.material.Icon
import androidx.wear.compose.material.PageIndicatorState
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.TimeText
import androidx.wear.compose.material.Vignette
import androidx.wear.compose.material.VignettePosition
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Top-level screen: a swipeable pager over the site overview and one page per
 * loadpoint (connected loadpoints first, same rule as the iOS watch app's
 * `connectedFirst`), plus a server switcher when more than one server is
 * synced from the phone. Mirrors ContentView (Swift) in evcc-io/app#349.
 */
@OptIn(ExperimentalWearFoundationApi::class)
@Composable
fun WearApp(
    viewModel: SiteViewModel = viewModel(),
) {
    val serverState by viewModel.serverState.collectAsStateWithLifecycle()
    val site by viewModel.site.collectAsStateWithLifecycle()
    val unreachable by viewModel.unreachable.collectAsStateWithLifecycle()
    val lastUpdate by viewModel.lastUpdate.collectAsStateWithLifecycle()
    val pendingModes by viewModel.pendingModes.collectAsStateWithLifecycle()
    val pendingAlwaysCharge by viewModel.pendingAlwaysCharge.collectAsStateWithLifecycle()
    val openLoadpoint by viewModel.openLoadpoint.collectAsStateWithLifecycle()
    val modeFailed by viewModel.modeFailed.collectAsStateWithLifecycle()

    if (serverState.servers.isEmpty()) {
        EmptyStateScreen()
        return
    }

    var showServerPicker by remember { mutableStateOf(false) }
    if (showServerPicker) {
        ServerPickerScreen(
            servers = serverState.servers,
            selectedId = serverState.selected?.id,
            onSelect = { id ->
                viewModel.selectServer(id)
                showServerPicker = false
            },
        )
        return
    }

    // Connected loadpoints first, offset kept as the real API index for mode POSTs.
    val loadpoints = (site?.loadpoints ?: emptyList()).withIndex().active()
        .sortedByDescending { it.value.connected == true }

    val pagerState = rememberPagerState(pageCount = { 1 + loadpoints.size })
    val scope = rememberCoroutineScope()
    LaunchedEffect(pagerState.settledPage, loadpoints.size) {
        loadpoints.getOrNull(pagerState.settledPage - 1)?.let { viewModel.loadpointOpened(it.index) }
    }
    LaunchedEffect(openLoadpoint, loadpoints.size) {
        // Page 0 is the overview. Not found: the loadpoints are still loading.
        val page = if (openLoadpoint == SiteViewModel.OVERVIEW) 0 else 1 + loadpoints.indexOfFirst { it.index == openLoadpoint }
        if (page > 0 || openLoadpoint == SiteViewModel.OVERVIEW) {
            pagerState.scrollToPage(page)
            viewModel.openLoadpointDone()
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        HorizontalPager(state = pagerState, modifier = Modifier.fillMaxSize()) { page ->
            val listState = rememberScalingLazyListState(initialCenterItemIndex = 0)
            Scaffold(
                timeText = { TimeText() },
                vignette = { Vignette(vignettePosition = VignettePosition.TopAndBottom) },
                positionIndicator = { if (page == 0) PositionIndicator(scalingLazyListState = listState) },
            ) {
                if (page == 0) {
                    Box(modifier = Modifier.fillMaxSize()) {
                        OverviewScreen(
                            site, unreachable, lastUpdate, listState,
                            serverChip = serverState.servers.size > 1,
                            onSelect = { heating ->
                                val first = loadpoints.indexOfFirst { it.value.chargerFeatureHeating == heating }
                                if (first >= 0) scope.launch { pagerState.animateScrollToPage(1 + first) }
                            },
                        )
                        if (serverState.servers.size > 1) {
                            // Only at the top of the list - once scrolled down,
                            // the chip would otherwise float over the rows.
                            // CompactChip, not Chip - a regular chip's ~52dp height dwarfs the
                            // watch face's own compact status pills it sits above.
                            AnimatedVisibility(
                                visible = !listState.canScrollBackward,
                                enter = fadeIn(),
                                exit = fadeOut(),
                                modifier = Modifier.align(Alignment.TopCenter),
                            ) {
                                CompactChip(
                                    onClick = { showServerPicker = true },
                                    label = { Text(serverState.selected?.displayTitle ?: "") },
                                    icon = { Icon(painterResource(R.drawable.ic_server), contentDescription = stringResource(R.string.widget_config_server)) },
                                    colors = ChipDefaults.secondaryChipColors(),
                                    modifier = Modifier.padding(top = 24.dp),
                                )
                            }
                        }
                    }
                } else {
                    val (index, loadpoint) = loadpoints[page - 1]
                    LoadpointScreen(
                        loadpoint = loadpoint,
                        index = index,
                        pendingMode = pendingModes[index],
                        pendingAlwaysCharge = pendingAlwaysCharge[index],
                        unreachable = unreachable,
                        lastUpdateMillis = lastUpdate,
                        onSetMode = { i, mode -> scope.launch { viewModel.setMode(i, mode) } },
                        onToggleAlwaysCharge = { i, active -> scope.launch { viewModel.toggleAlwaysCharge(i, active) } },
                    )
                }
            }
        }

        // Sideways paging needs a visible cue; swiping right only leaves the app on the overview.
        val pageIndicatorState = remember(pagerState) {
            object : PageIndicatorState {
                override val pageOffset get() = pagerState.currentPageOffsetFraction
                override val selectedPage get() = pagerState.currentPage
                override val pageCount get() = pagerState.pageCount
            }
        }
        HorizontalPageIndicator(pageIndicatorState = pageIndicatorState)

        if (modeFailed) {
            LaunchedEffect(Unit) {
                delay(2500)
                viewModel.modeFailedAcknowledged()
            }
            Chip(
                onClick = { viewModel.modeFailedAcknowledged() },
                label = { Text(stringResource(R.string.watch_modeFailed)) },
                colors = ChipDefaults.chipColors(backgroundColor = Color(Theme.EVCC_ORANGE)),
                modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 8.dp),
            )
        }
    }
}
