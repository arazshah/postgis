const {test}=require('node:test');const assert=require('node:assert/strict');
const {authURL,togglePassword}=require('../../../static/live/auth.js');
test('auth navigation accepts only same-origin Live auth URLs',()=>{const origin='https://live.postgis.ir';assert.equal(authURL('/live/auth/password/',origin),origin+'/live/auth/password/');for(const url of ['https://evil.test/live/auth/login/','/dashboard/','javascript:alert(1)','//evil.test/live/auth/login/'])assert.throws(()=>authURL(url,origin));});
test('password visibility toggle only changes its own field and preserves its value',()=>{
  const field={id:'id_password',type:'password',value:'example'},other={id:'id_other',type:'password'};
  const attrs={'aria-controls':field.id,'aria-pressed':'false'};
  const button={closest:()=>({elements:[field,other]}),getAttribute:key=>attrs[key],setAttribute:(key,value)=>attrs[key]=value};
  togglePassword(button);
  assert.equal(field.type,'text');assert.equal(attrs['aria-pressed'],'true');assert.equal(other.type,'password');
  togglePassword(button);
  assert.equal(field.type,'password');assert.equal(attrs['aria-pressed'],'false');assert.equal(field.value,'example');
});
