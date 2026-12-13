// Defaults for the original catalogue. An explicit admin selection always wins.
const employers = {
    'HFT & Market Making': ["Alphagrep","Graviton Research","IMC","NK Securities","Optiver","Quadeye","Quantbox"],
    'Quant & Trading': ["APT Portfolio","DE Shaw","Ebullient Securities","Futures First","Pace Stock Broking","Plutus Research","SquarePoint Capitals"],
    'Software & Platforms': ["Adobe","Amazon","Atlassian","CBX1","Coupa Software","Databricks","Google","Harness","HPE","IBM","InMobi","Intuit","Microsoft","Oracle","PeopleStrong","Rubrik","Salesforce","Sprinklr","Thoughtspot"],
    'AI, Data & Analytics': ["Accordion","Airamatrix","Auxo AI","Avathon","Axtria","EXL Services","HiLabs","Intellimation.ai","MavenMagnet","Raapid","Singulr AI","Zamp.AI"],
    'Banking & Finance': ["American Express","Axis Bank","Barclays","Commonwealth Bank of Australia","Deutsche Bank","Goldman Sachs","ICICI Bank","JP Morgan","Morgan Stanley","Natwest"],
    'Fintech & Payments': ["Bachatt","Juspay","Mastercard","NPCI","Navi","PayU","Razorpay","Stripe","Wex Fintech"],
    'Consulting & Advisory': ["Accenture","Auronova Consulting","BCG","Bain & Company","Deloitte","McKinsey","Miebach Consulting","PwC"],
    'Semiconductors, Hardware & Networks': ["Bharat Electronics Ltd","C-DAC","C-DOT","Cisco","Jio Platforms","KLA","Nokia","Nvidia","Qualcomm","Samsung","Texas Instruments"],
    'Consumer Tech & Commerce': ["Cars24","Eternal","Flipkart","Infoedge","Justdial","Kuku Technologies","Meesho","NoBroker Technologies Solutions","Spinny","Uber","Urban Company","Zepto"],
    'IT & Business Services': ["Alight Solutions","Capgemini","Cognizant","Evernorth Health Services","Infosys","LTI Mindtree","Morabu Hanshin","TCS","Tech Mahindra","Wipro"],
    'Core Engineering & Industry': ["Bajaj","HUL","OLA Electric","Reliance Industries Ltd","SLB"],
    'Education': ["Newton School","Nine Education"],
};
const companyCategories = [...Object.keys(employers), 'Uncategorized'];
const categoriesByName = new Map(Object.entries(employers).flatMap(([category, names]) =>
    names.map(name => [name.toLowerCase(), category])));
const categoryFor = name => categoriesByName.get(name.trim().toLowerCase()) || 'Uncategorized';

const patterns = {
    'Quant': /quant|futures trainee|trad(er|ing)|low latency|high frequency|\b(hft|qr|qt|qd)\b/i,
    'AI/ML': /\b(ai|ml|mlops|mle|nlp|llm|genai)\b|machine learning|deep learning|computer vision/i,
    'Data Science': /data|analytics|decision analyst|business intelligence/i,
    'Product': /product (manager|management|intern|analyst|designer|specialist|development)|\b(apm|pm)\b/i,
    'Hardware': /signal processing|hardware|silicon|analog|digital design|vlsi|asic|fpga|chip|circuit|verification|embedded|rtl\b/i,
    'Software Engineering': /software|member of technical staff|infrastructure engineer|technology engineer|high performance computing|developer|programmer|devops|front.?end|back.?end|full.?stack|technology analyst|\b(sde|swe|sdet|sre)\d*\b/i,
    'Consulting': /consult|advisory|strategy|business analyst/i,
    'Core Engineering': /core engineering|petroleum|mechanical|electrical|civil|chemical|manufacturing|graduate engineer|\bget\b/i,
};
const roleCategories = [...Object.keys(patterns), 'Other'];
function classify(role) {
    return role.roleCategory || Object.keys(patterns).find(key => patterns[key].test(role.roleName)) || 'Other';
}

const payFields = ['totalCTC', 'basePay', 'usdRate', ...[
    'kind', 'timing', 'amount', 'currency', 'firstYear', 'vesting', 'optionCount', 'exercisePrice', 'sharePrice',
].map(key => 'components.' + key)];
const roleFields = ['roleName', 'roleCategory', 'hiringFor'];
const projection = [
    'name', 'logo', 'category',
    ...[...roleFields, 'totalStipend'].map(key => 'roles.' + key),
    ...[...roleFields, 'season', 'hireCount', ...payFields, ...payFields.map(key => 'mtechPay.' + key)]
        .map(key => 'placementRoles.' + key),
].join(' ');

module.exports = { categoryFor, classify, companyCategories, roleCategories, projection };
