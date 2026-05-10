const fs = require('fs');
const path = require('path');

const userscriptPath = path.join(__dirname, '..', 'alioverlord-3000.user.js');
const userscriptSource = fs.readFileSync(userscriptPath, 'utf8');

function extractFunction(name) {
  const regex = new RegExp(`function\\s+${name}\\s*\\([^)]*\\)\\s*\\{`);
  const match = userscriptSource.match(regex);
  if (!match) throw new Error(`Function ${name} not found in userscript`);
  
  const startIndex = match.index;
  let braceCount = 0;
  let inString = false;
  let stringChar = null;
  let i = startIndex;
  
  for (; i < userscriptSource.length; i++) {
    const char = userscriptSource[i];
    
    if (inString) {
      if (char === '\\') {
        i++;
      } else if (char === stringChar) {
        inString = false;
        stringChar = null;
      }
    } else {
      if (char === '"' || char === "'" || char === '`') {
        inString = true;
        stringChar = char;
      } else if (char === '{') {
        braceCount++;
      } else if (char === '}') {
        braceCount--;
        if (braceCount === 0) {
          i++;
          break;
        }
      }
    }
  }
  
  const funcSource = userscriptSource.substring(startIndex, i);
  return new Function('log', `return ${funcSource}`)(function(){});
}

function extractConst(name) {
  const regex = new RegExp(`const\\s+${name}\\s*=\\s*\\[`);
  const match = userscriptSource.match(regex);
  if (!match) throw new Error(`Const ${name} not found in userscript`);
  
  const startIndex = match.index + match[0].length - 1; // start at [
  let bracketCount = 0;
  let inString = false;
  let stringChar = null;
  let i = startIndex;
  
  for (; i < userscriptSource.length; i++) {
    const char = userscriptSource[i];
    
    if (inString) {
      if (char === '\\') {
        i++;
      } else if (char === stringChar) {
        inString = false;
        stringChar = null;
      }
    } else {
      if (char === '"' || char === "'") {
        inString = true;
        stringChar = char;
      } else if (char === '[') {
        bracketCount++;
      } else if (char === ']') {
        bracketCount--;
        if (bracketCount === 0) {
          i++;
          break;
        }
      }
    }
  }
  
  const arrSource = userscriptSource.substring(startIndex, i);
  return eval(arrSource);
}

module.exports = { extractFunction, extractConst };
