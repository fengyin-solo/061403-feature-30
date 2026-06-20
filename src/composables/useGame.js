import { ref, computed, onMounted, onUnmounted } from 'vue'

const WEATHER_TYPES = {
  sunny: {
    name: '晴天',
    icon: '☀️',
    multiplier: 1,
    minDays: 1,
    maxDays: 2,
    bgClass: 'sunny'
  },
  cloudy: {
    name: '多云',
    icon: '⛅',
    multiplier: 1,
    minDays: 1,
    maxDays: 2,
    bgClass: 'cloudy'
  },
  lightSnow: {
    name: '小雪',
    icon: '🌨️',
    multiplier: 1.3,
    minDays: 1,
    maxDays: 2,
    bgClass: 'light-snow'
  },
  blizzard: {
    name: '暴风雪',
    icon: '❄️',
    multiplier: 2,
    minDays: 1,
    maxDays: 3,
    bgClass: 'blizzard'
  },
  extremeCold: {
    name: '极寒',
    icon: '🥶',
    multiplier: 2.5,
    minDays: 1,
    maxDays: 2,
    bgClass: 'extreme-cold'
  }
}

const WEATHER_TRANSITIONS = {
  sunny: { sunny: 0.3, cloudy: 0.4, lightSnow: 0.2, blizzard: 0.08, extremeCold: 0.02 },
  cloudy: { sunny: 0.25, cloudy: 0.3, lightSnow: 0.3, blizzard: 0.12, extremeCold: 0.03 },
  lightSnow: { sunny: 0.15, cloudy: 0.25, lightSnow: 0.35, blizzard: 0.2, extremeCold: 0.05 },
  blizzard: { sunny: 0.05, cloudy: 0.1, lightSnow: 0.25, blizzard: 0.4, extremeCold: 0.2 },
  extremeCold: { sunny: 0.02, cloudy: 0.05, lightSnow: 0.1, blizzard: 0.3, extremeCold: 0.53 }
}

export function useGame() {
  const temperature = ref(80)
  const heat = ref(50)
  const wood = ref(10)
  const food = ref(5)
  const hide = ref(0)
  const tools = ref(0)
  const isDay = ref(true)
  const dayCount = ref(1)
  const currentWeather = ref('sunny')
  const weatherDaysRemaining = ref(2)
  const dayNightStartTime = ref(Date.now())
  const gameOver = ref(false)
  const gameOverReason = ref('')
  const actionLog = ref([])

  const DAY_DURATION = 30000
  const NIGHT_DURATION = 20000
  const HEAT_CONSUMPTION_RATE = 2

  let dayNightTimer = null
  let nightConsumptionTimer = null
  let autoSaveTimer = null
  let dayNightTimeout = null

  const isNight = computed(() => !isDay.value)
  const isDanger = computed(() => temperature.value < 30)
  const canMakeFire = computed(() => wood.value >= 3)
  const canHunt = computed(() => tools.value > 0)
  const huntSuccessRate = computed(() => 0.3 + tools.value * 0.15)
  const isBlizzard = computed(() => currentWeather.value === 'blizzard' || currentWeather.value === 'extremeCold')
  const weatherInfo = computed(() => WEATHER_TYPES[currentWeather.value])
  const weatherMultiplier = computed(() => WEATHER_TYPES[currentWeather.value].multiplier)
  const dayNightRemaining = computed(() => {
    const duration = isDay.value ? DAY_DURATION : NIGHT_DURATION
    const elapsed = Date.now() - dayNightStartTime.value
    return Math.max(0, duration - elapsed)
  })

  function addLog(message, type = 'info') {
    const timestamp = new Date().toLocaleTimeString()
    actionLog.value.unshift({ message, type, timestamp })
    if (actionLog.value.length > 20) {
      actionLog.value.pop()
    }
  }

  function checkGameOver() {
    if (temperature.value <= 20) {
      gameOver.value = true
      gameOverReason.value = '体温过低，你在严寒中失去了意识...'
      stopTimers()
      addLog('游戏结束：体温过低！', 'danger')
    }
    if (temperature.value >= 100) {
      temperature.value = 100
    }
  }

  function consumeHeat() {
    if (gameOver.value) return
    
    const multiplier = weatherMultiplier.value
    const consumption = HEAT_CONSUMPTION_RATE * multiplier
    
    if (heat.value >= consumption) {
      heat.value -= consumption
      if (temperature.value < 80) {
        temperature.value = Math.min(80, temperature.value + 1)
      }
    } else {
      heat.value = 0
      temperature.value = Math.max(0, temperature.value - consumption)
      addLog('热量不足！体温正在下降...', 'warning')
    }
    
    checkGameOver()
  }

  function rollNextWeather() {
    const transitions = WEATHER_TRANSITIONS[currentWeather.value]
    const rand = Math.random()
    let cumulative = 0
    
    for (const [weather, prob] of Object.entries(transitions)) {
      cumulative += prob
      if (rand <= cumulative) {
        return weather
      }
    }
    return 'sunny'
  }

  function advanceWeather() {
    weatherDaysRemaining.value--
    if (weatherDaysRemaining.value <= 0) {
      const nextWeather = rollNextWeather()
      const oldWeather = currentWeather.value
      currentWeather.value = nextWeather
      
      const weatherConfig = WEATHER_TYPES[nextWeather]
      weatherDaysRemaining.value = Math.floor(Math.random() * (weatherConfig.maxDays - weatherConfig.minDays + 1)) + weatherConfig.minDays
      
      if (oldWeather !== nextWeather) {
        const weatherName = weatherConfig.name
        const weatherIcon = weatherConfig.icon
        const multText = weatherConfig.multiplier > 1 
          ? `消耗 x${weatherConfig.multiplier}` 
          : weatherConfig.multiplier < 1 
            ? `消耗 x${weatherConfig.multiplier}` 
            : '正常消耗'
        addLog(`${weatherIcon} 天气变化：${weatherName}（${multText}），持续 ${weatherDaysRemaining.value} 天`, 'weather')
      }
    }
  }

  function startNightCycle() {
    addLog(`夜幕降临，第 ${dayCount.value} 天结束`, 'info')
    nightConsumptionTimer = setInterval(() => {
      consumeHeat()
    }, 1000)
  }

  function startDayCycle() {
    dayCount.value++
    advanceWeather()
    addLog(`天亮了，第 ${dayCount.value} 天开始`, 'success')
    if (nightConsumptionTimer) {
      clearInterval(nightConsumptionTimer)
      nightConsumptionTimer = null
    }
  }

  function toggleDayNight() {
    isDay.value = !isDay.value
    dayNightStartTime.value = Date.now()
    stopTimers()
    startTimers()
    if (isDay.value) {
      startDayCycle()
    } else {
      startNightCycle()
    }
  }

  function triggerBlizzard() {
    currentWeather.value = 'blizzard'
    weatherDaysRemaining.value = Math.floor(Math.random() * 2) + 1
    addLog('⚠️ 暴风雪来袭！所有消耗加倍！', 'danger')
  }

  function chopWood() {
    if (gameOver.value || isNight.value) return
    
    const multiplier = weatherMultiplier.value
    const tempCost = 5 * multiplier
    
    temperature.value = Math.max(0, temperature.value - tempCost)
    const woodGained = Math.floor(Math.random() * 3) + 2
    wood.value += woodGained
    
    addLog(`砍柴：获得 ${woodGained} 木头，消耗 ${tempCost.toFixed(1)} 体温`, 'action')
    
    checkGameOver()
  }

  function hunt() {
    if (gameOver.value || isNight.value) return
    
    const multiplier = weatherMultiplier.value
    const tempCost = 8 * multiplier
    
    temperature.value = Math.max(0, temperature.value - tempCost)
    
    if (Math.random() < huntSuccessRate.value) {
      const foodGained = Math.floor(Math.random() * 3) + 2
      const hideGained = Math.floor(Math.random() * 2) + 1
      food.value += foodGained
      hide.value += hideGained
      addLog(`狩猎成功：获得 ${foodGained} 食物，${hideGained} 兽皮，消耗 ${tempCost.toFixed(1)} 体温`, 'success')
    } else {
      addLog(`狩猎失败：消耗 ${tempCost.toFixed(1)} 体温，空手而归`, 'warning')
    }
    
    checkGameOver()
  }

  function makeTools() {
    if (gameOver.value || isNight.value) return
    if (wood.value < 2 || hide.value < 1) {
      addLog('材料不足：需要 2 木头和 1 兽皮', 'warning')
      return
    }
    
    const multiplier = weatherMultiplier.value
    const tempCost = 6 * multiplier
    
    wood.value -= 2
    hide.value -= 1
    tools.value += 1
    temperature.value = Math.max(0, temperature.value - tempCost)
    
    addLog(`制作工具：获得 1 工具，消耗 ${tempCost.toFixed(1)} 体温`, 'success')
    checkGameOver()
  }

  function makeFire() {
    if (gameOver.value || !canMakeFire.value) {
      addLog('木头不足：生火需要 3 木头', 'warning')
      return
    }
    
    wood.value -= 3
    const heatGained = Math.floor(Math.random() * 20) + 25
    heat.value = Math.min(100, heat.value + heatGained)
    temperature.value = Math.min(100, temperature.value + 10)
    
    addLog(`生火：获得 ${heatGained} 热量，体温上升 10`, 'success')
  }

  function eatFood() {
    if (gameOver.value || food.value < 1) {
      addLog('没有食物了！', 'warning')
      return
    }
    
    food.value -= 1
    const tempGained = Math.floor(Math.random() * 10) + 5
    temperature.value = Math.min(100, temperature.value + tempGained)
    
    addLog(`进食：体温恢复 ${tempGained}`, 'success')
  }

  function startTimers(remainingTime = null) {
    if (dayNightTimer) {
      clearInterval(dayNightTimer)
      dayNightTimer = null
    }
    if (dayNightTimeout) {
      clearTimeout(dayNightTimeout)
      dayNightTimeout = null
    }
    if (autoSaveTimer) {
      clearInterval(autoSaveTimer)
    }
    
    if (remainingTime !== null && remainingTime > 0) {
      dayNightStartTime.value = Date.now() - ((isDay.value ? DAY_DURATION : NIGHT_DURATION) - remainingTime)
      dayNightTimeout = setTimeout(() => {
        dayNightTimeout = null
        toggleDayNight()
      }, remainingTime)
    } else {
      dayNightStartTime.value = Date.now()
      dayNightTimer = setInterval(() => {
        toggleDayNight()
      }, isDay.value ? DAY_DURATION : NIGHT_DURATION)
    }
    
    autoSaveTimer = setInterval(() => {
      saveGame('auto')
    }, 10000)
  }

  function stopTimers() {
    if (dayNightTimer) {
      clearInterval(dayNightTimer)
      dayNightTimer = null
    }
    if (dayNightTimeout) {
      clearTimeout(dayNightTimeout)
      dayNightTimeout = null
    }
    if (nightConsumptionTimer) {
      clearInterval(nightConsumptionTimer)
      nightConsumptionTimer = null
    }
    if (autoSaveTimer) {
      clearInterval(autoSaveTimer)
      autoSaveTimer = null
    }
  }

  function saveGame(slot = 'manual') {
    const gameState = {
      temperature: temperature.value,
      heat: heat.value,
      wood: wood.value,
      food: food.value,
      hide: hide.value,
      tools: tools.value,
      isDay: isDay.value,
      dayCount: dayCount.value,
      currentWeather: currentWeather.value,
      weatherDaysRemaining: weatherDaysRemaining.value,
      dayNightRemaining: dayNightRemaining.value,
      isBlizzard: isBlizzard.value,
      savedAt: Date.now()
    }
    localStorage.setItem(`snowSurvival_${slot}`, JSON.stringify(gameState))
    addLog(`游戏已保存到存档位：${slot === 'auto' ? '自动存档' : slot}`, 'info')
  }

  function loadGame(slot = 'auto') {
    const saved = localStorage.getItem(`snowSurvival_${slot}`)
    if (!saved) {
      addLog('没有找到存档', 'warning')
      return false
    }
    
    try {
      const gameState = JSON.parse(saved)
      temperature.value = gameState.temperature
      heat.value = gameState.heat
      wood.value = gameState.wood
      food.value = gameState.food
      hide.value = gameState.hide
      tools.value = gameState.tools
      isDay.value = gameState.isDay
      dayCount.value = gameState.dayCount
      
      if (gameState.currentWeather !== undefined) {
        currentWeather.value = gameState.currentWeather
        weatherDaysRemaining.value = gameState.weatherDaysRemaining || 1
      } else {
        currentWeather.value = gameState.isBlizzard ? 'blizzard' : 'sunny'
        weatherDaysRemaining.value = 1
      }
      
      const savedRemaining = gameState.dayNightRemaining !== undefined ? gameState.dayNightRemaining : null
      
      gameOver.value = false
      gameOverReason.value = ''
      actionLog.value = []
      
      stopTimers()
      startTimers(savedRemaining)
      
      if (!isDay.value) {
        startNightCycle()
      }
      
      addLog(`成功加载存档：${slot === 'auto' ? '自动存档' : slot}`, 'success')
      return true
    } catch (e) {
      addLog('存档损坏，无法加载', 'danger')
      return false
    }
  }

  function getSaveSlots() {
    const slots = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key.startsWith('snowSurvival_')) {
        const slotName = key.replace('snowSurvival_', '')
        try {
          const data = JSON.parse(localStorage.getItem(key))
          slots.push({
            name: slotName,
            dayCount: data.dayCount,
            savedAt: data.savedAt
          })
        } catch (e) {}
      }
    }
    return slots
  }

  function deleteSave(slot) {
    localStorage.removeItem(`snowSurvival_${slot}`)
    addLog(`已删除存档：${slot}`, 'info')
  }

  function restartGame() {
    temperature.value = 80
    heat.value = 50
    wood.value = 10
    food.value = 5
    hide.value = 0
    tools.value = 0
    isDay.value = true
    dayCount.value = 1
    currentWeather.value = 'sunny'
    weatherDaysRemaining.value = Math.floor(Math.random() * 2) + 1
    dayNightStartTime.value = Date.now()
    gameOver.value = false
    gameOverReason.value = ''
    actionLog.value = []
    
    localStorage.removeItem('snowSurvival_auto')
    
    stopTimers()
    startTimers()
    
    addLog('新游戏开始！祝你好运！', 'success')
  }

  onMounted(() => {
    const loaded = loadGame('auto')
    if (!loaded) {
      startTimers()
      addLog('欢迎来到雪地生存！白天收集资源，夜晚保持温暖。', 'info')
    }
  })

  onUnmounted(() => {
    stopTimers()
  })

  return {
    temperature,
    heat,
    wood,
    food,
    hide,
    tools,
    isDay,
    isNight,
    dayCount,
    isBlizzard,
    currentWeather,
    weatherInfo,
    weatherMultiplier,
    weatherDaysRemaining,
    gameOver,
    gameOverReason,
    actionLog,
    isDanger,
    canMakeFire,
    canHunt,
    huntSuccessRate,
    chopWood,
    hunt,
    makeTools,
    makeFire,
    eatFood,
    saveGame,
    loadGame,
    getSaveSlots,
    deleteSave,
    restartGame
  }
}
