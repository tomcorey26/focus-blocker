export function parseTimeString(timeStr) {
  const regex = /^(\d+)([hms])$|^(\d+)h(\d+)m?$/;
  const match = timeStr.match(regex);
  
  if (!match) {
    throw new Error('Invalid time format. Use: 30m, 2h, 1h30m, 90s');
  }
  
  if (match[1] && match[2]) {
    const value = parseInt(match[1]);
    const unit = match[2];
    
    switch (unit) {
      case 'h':
        return value * 60 * 60 * 1000;
      case 'm':
        return value * 60 * 1000;
      case 's':
        return value * 1000;
    }
  } else if (match[3] && match[4]) {
    const hours = parseInt(match[3]);
    const minutes = parseInt(match[4]);
    return (hours * 60 * 60 * 1000) + (minutes * 60 * 1000);
  }
  
  throw new Error('Invalid time format');
}

export function formatTimeRemaining(ms) {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  
  if (hours > 0) {
    const remainingMinutes = minutes % 60;
    return `${hours}h ${remainingMinutes}m`;
  } else if (minutes > 0) {
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
  } else {
    return `${seconds}s`;
  }
}