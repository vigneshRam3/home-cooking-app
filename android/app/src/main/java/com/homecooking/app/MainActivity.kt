package com.homecooking.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.homecooking.app.ui.theme.HomeCookingTheme

private enum class Tab(val labelRes: Int, val titleRes: Int, val icon: ImageVector) {
    Today(R.string.tab_today, R.string.today_title, Icons.Filled.Home),
    All(R.string.tab_all, R.string.all_title, Icons.Filled.Menu),
    Favorites(R.string.tab_favorites, R.string.favorites_title, Icons.Filled.Favorite),
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { HomeCookingTheme { HomeCookingApp() } }
    }
}

@androidx.compose.runtime.Composable
private fun HomeCookingApp() {
    var selected by rememberSaveable { mutableIntStateOf(0) }
    Scaffold(
        bottomBar = {
            NavigationBar {
                Tab.entries.forEachIndexed { index, tab ->
                    NavigationBarItem(
                        selected = selected == index,
                        onClick = { selected = index },
                        icon = { Icon(tab.icon, contentDescription = null) },
                        label = { Text(stringResource(tab.labelRes)) },
                        alwaysShowLabel = true,
                    )
                }
            }
        },
    ) { padding: PaddingValues ->
        Box(Modifier.fillMaxSize().padding(padding).padding(20.dp)) {
            Column {
                Text(stringResource(Tab.entries[selected].titleRes), style = MaterialTheme.typography.headlineMedium)
                Text(stringResource(R.string.coming_soon), style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}
