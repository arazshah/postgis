from django import forms

from accounts.models import normalize_mobile

from .models import Registration


class RegistrationForm(forms.ModelForm):
    phone = forms.CharField(label='شماره همراه', max_length=24, widget=forms.TextInput(attrs={'dir': 'ltr', 'inputmode': 'tel', 'autocomplete': 'tel'}))
    sectors = forms.MultipleChoiceField(label='حوزه کاری', required=False, widget=forms.CheckboxSelectMultiple)
    interests = forms.MultipleChoiceField(label='علاقه‌مندی', required=False, widget=forms.CheckboxSelectMultiple)

    class Meta:
        model = Registration
        fields = ['full_name', 'phone', 'organization', 'position', 'email', 'sectors', 'interests']

    def __init__(self, *args, event, **kwargs):
        super().__init__(*args, **kwargs)
        for key in ('sectors', 'interests'):
            self.fields[key].choices = [(s.strip(), s.strip()) for s in getattr(event, key).splitlines() if s.strip()]

    def clean_phone(self):
        return normalize_mobile(self.cleaned_data['phone'])
