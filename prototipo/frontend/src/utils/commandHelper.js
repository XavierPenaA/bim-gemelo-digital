/**
 * Helper para estandarizar y normalizar comandos y controles de actuadores IoT en el Gemelo Digital.
 * Soporta retrocompatibilidad con strings simples (ej: "setLight1") y definiciones ricas con tipos y valores.
 */

export function normalizeCommand(cmd, index = 0) {
  if (!cmd) return null;

  // Si ya es un objeto estructurado
  if (typeof cmd === 'object' && cmd !== null) {
    const method = cmd.method || cmd.name || `cmd_${index}`;
    const name = cmd.name || cmd.label || method;
    const type = cmd.type || 'boolean';

    return {
      id: cmd.id || `cmd_${index}_${method}`,
      name: name,
      method: method,
      type: type,
      // Para booleanos
      on_value: cmd.on_value !== undefined ? cmd.on_value : true,
      off_value: cmd.off_value !== undefined ? cmd.off_value : false,
      // Para rangos / sliders
      min: cmd.min !== undefined ? Number(cmd.min) : 0,
      max: cmd.max !== undefined ? Number(cmd.max) : 100,
      step: cmd.step !== undefined ? Number(cmd.step) : 1,
      unit: cmd.unit || '%',
      // Para pulsadores (trigger)
      trigger_value: cmd.trigger_value !== undefined ? cmd.trigger_value : true,
      // Para selectores (enum)
      options: Array.isArray(cmd.options) 
        ? cmd.options 
        : (typeof cmd.options === 'string' ? cmd.options.split(',').map(s => s.trim()).filter(Boolean) : ['AUTO', 'MANUAL', 'OFF'])
    };
  }

  // Si es un string simple (compatibilidad previa)
  if (typeof cmd === 'string') {
    const cleanMethod = cmd.trim();
    const lower = cleanMethod.toLowerCase();
    
    // Heurísticas inteligentes para strings heredados
    if (lower.includes('alarm')) {
      return {
        id: `cmd_${index}_${cleanMethod}`,
        name: cleanMethod,
        method: cleanMethod,
        type: 'trigger',
        trigger_value: true,
        on_value: true,
        off_value: false,
        min: 0,
        max: 100,
        step: 1,
        unit: '',
        options: []
      };
    }

    if (lower.includes('open') || lower.includes('servo') || lower.includes('vent') || lower.includes('dimmer') || lower.includes('speed')) {
      return {
        id: `cmd_${index}_${cleanMethod}`,
        name: cleanMethod,
        method: cleanMethod,
        type: 'range',
        min: 0,
        max: 100,
        step: 5,
        unit: '%',
        on_value: true,
        off_value: false,
        trigger_value: true,
        options: []
      };
    }

    // Por defecto: booleano ON/OFF
    return {
      id: `cmd_${index}_${cleanMethod}`,
      name: cleanMethod,
      method: cleanMethod,
      type: 'boolean',
      on_value: true,
      off_value: false,
      min: 0,
      max: 100,
      step: 1,
      unit: '',
      trigger_value: true,
      options: []
    };
  }

  return null;
}

export function normalizeCommands(commandsList) {
  if (!Array.isArray(commandsList)) return [];
  return commandsList.map((cmd, idx) => normalizeCommand(cmd, idx)).filter(Boolean);
}

